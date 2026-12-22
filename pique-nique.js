const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyuRgwAiAtnVkkGQ6U9_zyVx04hXplaf9bpMb8geN5hVrHz_n-KMO4NnelRpoOIYRtDeA/exec";
    const DATE_SIMULATION_ISO = null;
    const STICKY_META_COUNT = 7;
    const PICNIC_CONFIRM_TOKEN = "oX58-dKp1";

    let picnicModeById = {};
    let rawHebByCodeMap = new Map();
    let sejoursConfirmesData = [];
    let confirmedPicnicMap = new Map();
    let confirmedPicnicCounts = new Map();
    let currentDisplayedPicnicTotal = 0;
    let confirmationEnCours = false;
    let tableauVisible = false;
    let prochainsJoursVisible = false;
    let afficherZeroPN = false;
    let stickyColumnsWidthCache = 0;
    let dateReferenceOverrideIso = DATE_SIMULATION_ISO || null;
    let nbCumulJours = 1;
    let editingCommentRowIndex = null;
    let savingCommentRowIndex = false;

    function afficherToast(message, type = "info") {
      const el = document.getElementById("toast-picnic");
      if (!el) return;
      el.className = `alert alert-${type} py-2 px-3 small`;
      el.textContent = message;
      el.style.display = "block";
    }

    function cacherToast() {
      const el = document.getElementById("toast-picnic");
      if (el) el.style.display = "none";
    }

    function getUrlToken() {
      const params = new URLSearchParams(window.location.search);
      const qToken = (params.get("token") || "").trim();
      if (qToken) return qToken;
      return (window.location.hash || "").replace(/^#/, "").trim();
    }

    function hasValidConfirmToken() {
      const tok = getUrlToken();
      return Boolean(tok && tok === PICNIC_CONFIRM_TOKEN);
    }

    function getDateReference() {
      if (dateReferenceOverrideIso) {
        const parsed = parseDateSafe(dateReferenceOverrideIso);
        if (parsed) return parsed;
      }
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }

    function synchroniserControlesReference() {
      const input = document.getElementById("ref-date-input");
      if (input) input.value = toIsoDay(getDateReference());
      const select = document.getElementById("cumul-jours-select");
      if (select) select.value = String(nbCumulJours);
    }

    function onDateReferenceChange() {
      const input = document.getElementById("ref-date-input");
      const parsed = input ? parseDateSafe(input.value) : null;
      dateReferenceOverrideIso = parsed ? toIsoDay(parsed) : null;
      rendreVuePiqueNiques();
    }

    function resetDateReference() {
      dateReferenceOverrideIso = DATE_SIMULATION_ISO || null;
      synchroniserControlesReference();
      rendreVuePiqueNiques();
    }

    function onCumulJoursChange() {
      const select = document.getElementById("cumul-jours-select");
      const val = parseInt(select?.value || "1", 10);
      nbCumulJours = Number.isFinite(val) && val >= 1 ? val : 1;
      rendreVuePiqueNiques();
    }

    function setChargementGlobal(actif) {
      const loader = document.getElementById("loader-picnic");
      loader.classList.toggle("active", actif);
      loader.setAttribute("aria-busy", actif ? "true" : "false");
      document.body.style.overflow = actif ? "hidden" : "";
    }

    function parseDateSafe(val) {
      if (!val) return null;
      if (val instanceof Date && !isNaN(val.getTime())) {
        return new Date(val.getFullYear(), val.getMonth(), val.getDate());
      }
      const str = String(val).trim();
      const fr = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
      if (fr) {
        const y = fr[3].length === 2 ? 2000 + Number(fr[3]) : Number(fr[3]);
        return new Date(y, Number(fr[2]) - 1, Number(fr[1]));
      }
      const d = new Date(str);
      if (isNaN(d.getTime())) return null;
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    function parseNombreSheet(val) {
      if (val === null || val === undefined || val === "") return 0;
      if (typeof val === "number") return Number.isFinite(val) ? val : 0;
      const str = String(val).trim();
      if (!str || str.startsWith("#")) return 0;
      const cleaned = str
        .replace(/\u00a0/g, " ")
        .replace(/\s+/g, "")
        .replace(",", ".")
        .replace(/[^0-9.-]/g, "");
      const n = parseFloat(cleaned);
      return Number.isFinite(n) ? n : 0;
    }

    function toIsoDay(d) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }

    function formatJourLettre(d) {
      if (!d) return "--";
      const texte = new Intl.DateTimeFormat("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long"
      }).format(d);
      return texte.charAt(0).toUpperCase() + texte.slice(1);
    }

    function formatJourCourt(d) {
      if (!d) return "--";
      const texte = new Intl.DateTimeFormat("fr-FR", {
        weekday: "short",
        day: "2-digit",
        month: "2-digit"
      }).format(d).replace(".", "");
      return texte.charAt(0).toUpperCase() + texte.slice(1);
    }

    function formatCourt(d) {
      if (!d) return "-";
      return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
    }

    function formatDateHeureLocale(d = new Date()) {
      const parts = new Intl.DateTimeFormat("fr-FR", {
        timeZone: "Europe/Paris",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).formatToParts(d);
      const get = (type) => parts.find((p) => p.type === type)?.value || "";
      return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
    }

    function formatConfirmedAtLabel(confirmedAt, includeYear = false) {
      if (!confirmedAt) return "";
      const m = String(confirmedAt).trim().match(/^(\d{2}\/\d{2})\/(\d{4})\s+(\d{1,2}:\d{2})$/);
      if (m) {
        return includeYear ? `${m[1]}/${m[2]} à ${m[3]}` : `${m[1]} à ${m[3]}`;
      }
      return String(confirmedAt).trim();
    }

    function escapeHtml(str) {
      return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function renderCommentaireBlock(commentaire, compact = false) {
      const clean = String(commentaire || "").trim();
      if (!clean) return "";
      const cls = compact ? "picnic-comment-box picnic-comment-box--compact" : "picnic-comment-box";
      return `<div class="${cls}">💬 ${escapeHtml(clean)}</div>`;
    }

    function renderCommentButtonAndEditor(sejour) {
      if (!hasValidConfirmToken() || !sejour || !sejour.rowIndex) return "";
      const rowIndex = sejour.rowIndex;
      const isEditing = editingCommentRowIndex === rowIndex;
      const labelBtn = sejour.commentaireY ? "Modifier commentaire" : "Ajouter un commentaire";

      if (!isEditing) {
        return `
          <div class="mt-1 no-print">
            <button
              type="button"
              class="picnic-comment-btn-subtle"
              onclick="ouvrirEditionCommentaire(${rowIndex})"
            >
              <span aria-hidden="true">💬</span>
              <span>${escapeHtml(labelBtn)}</span>
            </button>
          </div>
        `;
      }

      return `
        <div class="picnic-comment-editor no-print">
          <label for="input-comment-y-${rowIndex}" class="form-label small fw-semibold text-dark mb-1">
            Commentaire colonne Y (ligne ${rowIndex})
          </label>
          <textarea
            id="input-comment-y-${rowIndex}"
            class="form-control form-control-sm"
            rows="2"
            placeholder="Ex. : Sans gluten, panier supplémentaire..."
          >${escapeHtml(sejour.commentaireY || "")}</textarea>
          <div class="d-flex gap-2 mt-2">
            <button
              type="button"
              class="btn btn-sm btn-warning fw-semibold"
              ${savingCommentRowIndex ? "disabled" : ""}
              onclick="enregistrerCommentaireColY(${rowIndex})"
            >
              ${savingCommentRowIndex ? "Enregistrement..." : "Enregistrer"}
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-secondary"
              ${savingCommentRowIndex ? "disabled" : ""}
              onclick="fermerEditionCommentaire()"
            >
              Annuler
            </button>
          </div>
        </div>
      `;
    }

    function normaliserTexteComparaison(str) {
      return String(str || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toUpperCase();
    }

    function formaterLabelVan(van) {
      if (van === null || van === undefined) return "";
      const clean = String(van).trim();
      if (clean === "") return "";
      const matchVan = clean.match(/^(?:van|minibus)\s*(?:n°|no|#)?\s*(.+)$/i);
      if (matchVan) {
        const prefix = /^minibus/i.test(clean) ? "Minibus" : "Van";
        return `${prefix} n°${matchVan[1].trim()}`;
      }
      return `Van n°${clean}`;
    }

    function renderVerifyPill(isoDate, compact = false) {
      const isVerified = confirmedPicnicMap.has(isoDate);
      const confirmedAt = confirmedPicnicMap.get(isoDate) || "";
      const sizeCls = compact ? "verify-pill--sm" : "";

      if (isVerified) {
        const titleAt = formatConfirmedAtLabel(confirmedAt, true);
        return `
          <span class="verify-pill verify-pill--ok ${sizeCls}" title="${titleAt ? `Confirmé le ${escapeHtml(titleAt)}` : "Confirmé"}">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="7" fill="currentColor" opacity="0.16"/>
              <path d="M4.5 8.2L7 10.7L11.7 5.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span>Vérifié</span>
          </span>
        `;
      }

      return `
        <span class="verify-pill verify-pill--pending ${sizeCls}">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.6"/>
            <path d="M8 4.8V8.4M8 11.2H8.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
          </svg>
          <span>Non vérifié</span>
        </span>
      `;
    }

    function estMarqueJ1ParIdOuMode(sejour) {
      if (normaliserTexteComparaison(sejour?.picnicMode).startsWith("J1")) return true;
      const codeUpper = normaliserTexteComparaison(sejour?.codeSejour);
      if (!codeUpper) return false;
      if (normaliserTexteComparaison(picnicModeById[codeUpper]).startsWith("J1")) return true;
      return Object.entries(picnicModeById).some(([key, mode]) => {
        const k = normaliserTexteComparaison(key);
        const m = normaliserTexteComparaison(mode);
        return k && m.startsWith("J1") && (
          codeUpper === k ||
          codeUpper.startsWith(k + " ") ||
          codeUpper.startsWith(k + "-") ||
          codeUpper.startsWith(k + "_")
        );
      });
    }

    function estSejourPicnicJ1(sejour) {
      const hebUpper = normaliserTexteComparaison(sejour?.hebergement);
      if (!hebUpper || !hebUpper.includes("LPC")) return true;
      return estMarqueJ1ParIdOuMode(sejour);
    }

    function construireMapHebergementsBruts(bruts) {
      const map = new Map();
      (bruts || []).forEach((raw) => {
        const s = normaliserSejour(raw);
        const codeKey = normaliserTexteComparaison(s?.codeSejour);
        if (!codeKey) return;
        const depKey = s.dateDepart ? toIsoDay(s.dateDepart) : "";
        const groupKey = `${codeKey}__${depKey}`;

        String(s?.hebergement || "")
          .split(/[\r\n;,|]+/)
          .map((part) => part.trim())
          .filter(Boolean)
          .forEach((part) => {
            const hebNorm = normaliserTexteComparaison(part);
            if (!hebNorm) return;
            if (!map.has(groupKey)) map.set(groupKey, new Map());
            map.get(groupKey).set(hebNorm, part);
          });
      });
      return map;
    }

    function getInfosVerificationLpc(sejour, hebByCodeMap) {
      if (estMarqueJ1ParIdOuMode(sejour)) return { flagged: false, labels: [] };
      const hebUpper = normaliserTexteComparaison(sejour?.hebergement);
      const codeKey = normaliserTexteComparaison(sejour?.codeSejour);
      const depKey = sejour?.dateDepart ? toIsoDay(sejour.dateDepart) : "";
      const hebMap = hebByCodeMap.get(`${codeKey}__${depKey}`) || hebByCodeMap.get(`${codeKey}__`);
      const labels = hebMap ? Array.from(hebMap.values()) : [];
      if (!hebUpper && labels.length === 0) return { flagged: true, labels: ["Hébergement manquant (col. I)"] };
      if (!hebMap || hebMap.size < 2) return { flagged: false, labels: [] };
      const hasLpc = Array.from(hebMap.keys()).some((k) => k.includes("LPC"));
      return { flagged: hasLpc, labels };
    }

    function normaliserSejour(raw) {
      const isArr = Array.isArray(raw);
      const dateDepart = parseDateSafe(isArr ? raw[0] : (raw.dateDepart || raw.colA));
      const dateFin = parseDateSafe(isArr ? raw[1] : (raw.dateFin || raw.colB || raw.dateDepart));
      const dureeRaw = isArr ? raw[2] : (raw.duree || raw.colC || "");
      const codeSejour = String(isArr ? raw[3] : (raw.idSejour || raw.codeSejour || raw.colD || "")).trim();
      const nbInscrits = parseNombreSheet(isArr ? raw[5] : (raw.inscritsReel ?? raw.nbInscrits ?? raw.colF ?? 0));
      const picNicTotal = parseNombreSheet(isArr ? raw[6] : (raw.picNic ?? raw.piqueNiques ?? raw.colG ?? 0));
      const hebergement = String(
        isArr ? raw[8] : (raw.hebergements ?? raw.hebergement ?? raw.nomHebergement ?? raw.colI ?? "")
      ).trim();
      const statut = String(isArr ? raw[14] : (raw.statutSejour || raw.etatSejour || raw.colO || "")).trim();
      const guide = String(isArr ? raw[18] : (raw.guide || raw.colS || "")).trim();
      const rawVan = isArr ? raw[20] : (raw.van ?? raw.colU ?? raw.col_u ?? "");
      const van = (rawVan === null || rawVan === undefined) ? "" : String(rawVan).trim();
      const commentaireY = String(
        isArr ? (raw[24] || "") : (raw.commentaireY || raw.commentaireColY || raw.colY || "")
      ).trim();
      const picnicMode = String(isArr ? "" : (raw.picnicMode || "")).trim().toUpperCase();
      const rowIndex = isArr ? null : (parseInt(raw.rowIndex, 10) || null);

      let nbJours = parseInt(dureeRaw, 10);
      if ((!nbJours || nbJours < 1) && dateDepart && dateFin) {
        nbJours = Math.max(1, Math.round((dateFin - dateDepart) / 86400000) + 1);
      }
      if (!nbJours || nbJours < 1) nbJours = 1;

      return {
        rowIndex, dateDepart, dateFin: dateFin || dateDepart,
        dureeLabel: dureeRaw ? String(dureeRaw).trim() : `${nbJours} j`,
        nbJours, codeSejour, nbInscrits, picNicTotal, hebergement, statut, guide, van, commentaireY, picnicMode
      };
    }

    function repartirPicnicsParJour(sejour) {
      const map = new Map();
      if (!sejour.dateDepart || sejour.picNicTotal <= 0) return map;
      if (estSejourPicnicJ1(sejour)) {
        map.set(toIsoDay(sejour.dateDepart), sejour.picNicTotal);
        return map;
      }
      const joursCount = sejour.nbJours;
      const base = Math.floor(sejour.picNicTotal / joursCount);
      let reste = sejour.picNicTotal % joursCount;
      for (let i = 0; i < joursCount; i++) {
        const d = new Date(sejour.dateDepart);
        d.setDate(d.getDate() + i);
        const part = base + (reste > 0 ? 1 : 0);
        if (reste > 0) reste--;
        map.set(toIsoDay(d), part);
      }
      return map;
    }

    function appliquerColonnesFigees() {
      const table = document.querySelector(".picnic-table");
      if (!table) return;
      const headerCells = Array.from(table.querySelectorAll("thead th"));
      if (headerCells.length < STICKY_META_COUNT) return;
      const offsets = [];
      let acc = 0;
      for (let i = 0; i < STICKY_META_COUNT; i++) {
        offsets.push(acc);
        acc += Math.round(headerCells[i].getBoundingClientRect().width);
      }
      stickyColumnsWidthCache = acc;
      headerCells.forEach((th, idx) => {
        if (idx < STICKY_META_COUNT) {
          th.classList.add("sticky-col");
          th.style.setProperty("--sticky-left", `${offsets[idx]}px`);
          th.classList.toggle("sticky-col-end", idx === STICKY_META_COUNT - 1);
        }
      });
      table.querySelectorAll("tbody tr").forEach((tr) => {
        const cells = Array.from(tr.children);
        if (cells.length < STICKY_META_COUNT) return;
        for (let i = 0; i < STICKY_META_COUNT; i++) {
          cells[i].classList.add("sticky-col");
          cells[i].style.setProperty("--sticky-left", `${offsets[i]}px`);
          cells[i].classList.toggle("sticky-col-end", i === STICKY_META_COUNT - 1);
        }
      });
      const footCells = Array.from(table.querySelectorAll("tfoot tr td"));
      if (footCells.length >= 2) {
        footCells[0].classList.add("sticky-col");
        footCells[0].style.setProperty("--sticky-left", "0px");
        footCells[0].classList.add("sticky-col-end");
      }
    }

    function allerAJPlus1() {
      if (!tableauVisible) {
        tableauVisible = true;
        majEtatTableau();
        requestAnimationFrame(() => requestAnimationFrame(() => allerAJPlus1()));
        return;
      }
      appliquerColonnesFigees();
      const wrapper = document.getElementById("picnic-wrapper");
      const targetTh = document.querySelector("#picnic-thead th.picnic-day-tomorrow");
      if (!wrapper || !targetTh) return;
      wrapper.scrollTo({ left: Math.max(0, targetTh.offsetLeft - stickyColumnsWidthCache), behavior: "smooth" });
    }

    function majBoutonZeroPN() {
      const btn = document.getElementById("btn-toggle-zero-pn");
      if (!btn) return;
      btn.setAttribute("aria-pressed", afficherZeroPN ? "true" : "false");
      btn.classList.toggle("btn-outline-secondary", !afficherZeroPN);
      btn.classList.toggle("btn-secondary", afficherZeroPN);
      btn.classList.toggle("text-white", afficherZeroPN);
    }

    function toggleZeroPN() {
      afficherZeroPN = !afficherZeroPN;
      majBoutonZeroPN();
      rendreVuePiqueNiques();
    }

    function toggleProchainsJours() {
      prochainsJoursVisible = !prochainsJoursVisible;
      const section = document.getElementById("picnic-next-days-section");
      const btn = document.getElementById("btn-toggle-prochains-jours");
      if (section) section.style.display = prochainsJoursVisible ? "block" : "none";
      if (btn) {
        btn.setAttribute("aria-expanded", prochainsJoursVisible ? "true" : "false");
        btn.textContent = prochainsJoursVisible ? "Masquer prochains jours" : "Voir prochains jours";
      }
    }

    function majEtatTableau() {
      const section = document.getElementById("picnic-table-section");
      const btn = document.getElementById("btn-toggle-tableau");
      section.style.display = tableauVisible ? "block" : "none";
      btn.textContent = tableauVisible ? "Masquer le tableau" : "Afficher le tableau";
      if (tableauVisible) requestAnimationFrame(() => appliquerColonnesFigees());
    }

    function toggleTableauPicnic() {
      tableauVisible = !tableauVisible;
      majEtatTableau();
    }

    function hydraterConfirmations(data) {
      confirmedPicnicMap = new Map();
      confirmedPicnicCounts = new Map();

      const mapObj = data?.confirmedPicnicConfirmations;
      if (mapObj && typeof mapObj === "object") {
        Object.entries(mapObj).forEach(([iso, val]) => {
          const key = String(iso || "").trim();
          if (key) confirmedPicnicMap.set(key, String(val || "").trim());
        });
      }

      const countsObj = data?.confirmedPicnicCounts;
      if (countsObj && typeof countsObj === "object") {
        Object.entries(countsObj).forEach(([iso, val]) => {
          const key = String(iso || "").trim();
          const num = Number(val);
          if (key && Number.isFinite(num)) confirmedPicnicCounts.set(key, num);
        });
      }

      const arr = Array.isArray(data?.confirmedPicnicDates) ? data.confirmedPicnicDates : [];
      arr.forEach((iso) => {
        const key = String(iso || "").trim();
        if (key && !confirmedPicnicMap.has(key)) {
          confirmedPicnicMap.set(key, "");
        }
      });
    }

    async function confirmerDatePicnic(isoDate, picnicCount = 0, isOverwrite = false) {
      if (!hasValidConfirmToken() || confirmationEnCours || !isoDate) return;
      const banner = document.getElementById("banner-picnic");
      banner.style.display = "none";
      cacherToast();
      confirmationEnCours = true;
      rendreVuePiqueNiques();

      try {
        const safeCount = Number.isFinite(Number(picnicCount)) ? Number(picnicCount) : 0;
        const overwriteParam = isOverwrite ? "&overwrite=1&force=1" : "";
        const url = `${APPS_SCRIPT_URL}?action=confirmPicnicDate&date=${encodeURIComponent(isoDate)}&picnicCount=${encodeURIComponent(safeCount)}&token=${encodeURIComponent(getUrlToken())}${overwriteParam}&_=${Date.now()}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();
        if (data.status !== "success") {
          throw new Error(data.message || "Impossible d'enregistrer la confirmation.");
        }

        const previousSaved = confirmedPicnicCounts.get(isoDate);
        hydraterConfirmations(data);

        const serverCount = data?.confirmedPicnicCounts?.[isoDate];
        const serverAt = data?.confirmedPicnicConfirmations?.[isoDate] || data?.confirmedAt;

        if (isOverwrite && serverCount !== undefined && Number(serverCount) === previousSaved && Number(serverCount) !== safeCount) {
          afficherToast(
            `Le serveur Apps Script n'a pas écrasé la validation (${serverCount} PN conservés). Vérifiez que confirmPicnicDate accepte overwrite=1 / force=1.`,
            "warning"
          );
        } else {
          const nowLabel = serverAt || formatDateHeureLocale(new Date());
          confirmedPicnicMap.set(isoDate, nowLabel);
          confirmedPicnicCounts.set(isoDate, safeCount);
          afficherToast(
            `Validation ${isOverwrite ? "mise à jour" : "enregistrée"} pour le ${isoDate} (${safeCount} PN • ${formatConfirmedAtLabel(nowLabel, true)}).`,
            "success"
          );
        }
      } catch (err) {
        banner.textContent = "⛔ " + err.message;
        banner.style.display = "block";
      } finally {
        confirmationEnCours = false;
        rendreVuePiqueNiques();
      }
    }

    function rendreControleConfirmation(tomorrowIso, tomorrowDate) {
      const topBadge = document.getElementById("picnic-verify-badge-top");
      const footer = document.getElementById("picnic-confirm-footer");
      const heroAlert = document.getElementById("hero-prep-alert");

      if (topBadge) topBadge.innerHTML = renderVerifyPill(tomorrowIso, false);

      const isTokenMode = hasValidConfirmToken();
      const isVerified = confirmedPicnicMap.has(tomorrowIso);
      const confirmedAt = confirmedPicnicMap.get(tomorrowIso) || "";
      const labelDate = formatJourLettre(tomorrowDate);
      const labelAt = formatConfirmedAtLabel(confirmedAt, true);

      const hasSavedCount = confirmedPicnicCounts.has(tomorrowIso);
      const savedCount = hasSavedCount ? confirmedPicnicCounts.get(tomorrowIso) : null;
      const delta = hasSavedCount ? (currentDisplayedPicnicTotal - savedCount) : 0;
      const hasChanged = isVerified && hasSavedCount && delta !== 0;
      const deltaLabel = delta > 0 ? `+${delta}` : `${delta}`;

      if (heroAlert) {
        if (hasChanged) {
          heroAlert.className = "picnic-hero-alert";
          heroAlert.style.display = "flex";
          const contactLine = isTokenMode
            ? ""
            : `<div class="picnic-hero-alert-sub">Contacter Azimut pour être sûr de la quantité</div>`;
          heroAlert.innerHTML = `
            <span class="picnic-hero-delta">écart ${escapeHtml(deltaLabel)}</span>
            <div class="picnic-hero-alert-top">
              <span>⚠️ Quantité changée depuis validation (${savedCount} vs ${currentDisplayedPicnicTotal})</span>
            </div>
            ${contactLine}
          `;
        } else {
          heroAlert.style.display = "none";
          heroAlert.innerHTML = "";
        }
      }

      if (!footer) return;
      if (!isTokenMode || nbCumulJours > 1) {
        footer.style.display = "none";
        footer.innerHTML = "";
        return;
      }

      footer.style.display = "flex";
      if (isVerified && !hasChanged) {
        footer.innerHTML = `
          <span class="small text-success fw-semibold">
            Données confirmées pour le ${escapeHtml(labelDate)}.
          </span>
          <button type="button" class="btn btn-sm btn-outline-success" disabled>Vérifier cette date ✓</button>
        `;
      } else if (isVerified && hasChanged) {
        footer.innerHTML = `
          <span class="small text-warning-emphasis fw-semibold">
            Quantité modifiée (${savedCount} → ${currentDisplayedPicnicTotal} PN${labelAt ? `, validé le ${escapeHtml(labelAt)}` : ""}).
          </span>
          <button
            type="button"
            class="btn btn-sm btn-warning fw-semibold"
            ${confirmationEnCours ? "disabled" : ""}
            onclick="confirmerDatePicnic('${escapeHtml(tomorrowIso)}', ${currentDisplayedPicnicTotal}, true)"
          >
            ${confirmationEnCours ? "Mise à jour..." : "Mettre à jour la validation"}
          </button>
        `;
      } else {
        footer.innerHTML = `
          <span class="small text-secondary">Validation cuisine pour le ${escapeHtml(labelDate)} (${currentDisplayedPicnicTotal} PN).</span>
          <button
            type="button"
            class="btn btn-sm btn-success fw-semibold"
            ${confirmationEnCours ? "disabled" : ""}
            onclick="confirmerDatePicnic('${escapeHtml(tomorrowIso)}', ${currentDisplayedPicnicTotal}, false)"
          >
            ${confirmationEnCours ? "Enregistrement..." : "Vérifier cette date"}
          </button>
        `;
      }
    }

    async function chargerPiqueNiques() {
      const banner = document.getElementById("banner-picnic");
      banner.style.display = "none";
      document.getElementById("picnic-table-section").style.display = "none";
      setChargementGlobal(true);

      try {
        const res = await fetch(`${APPS_SCRIPT_URL}?action=getPlanningSejoursData&_=${Date.now()}`, { cache: "no-store" });
        const data = await res.json();
        if (data.status !== "success") {
          throw new Error(data.message || "Erreur de lecture des séjours.");
        }

        const rawModes = data.picnicModeById && typeof data.picnicModeById === "object" ? data.picnicModeById : {};
        picnicModeById = {};
        Object.entries(rawModes).forEach(([code, mode]) => {
          const codeNorm = normaliserTexteComparaison(code);
          const modeNorm = normaliserTexteComparaison(mode);
          if (codeNorm) picnicModeById[codeNorm] = modeNorm;
        });

        hydraterConfirmations(data);

        const bruts = Array.isArray(data.sejours) ? data.sejours : [];
        rawHebByCodeMap = construireMapHebergementsBruts(bruts);
        sejoursConfirmesData = bruts
          .map(normaliserSejour)
          .filter((s) => s.codeSejour && s.statut.toLowerCase().includes("confirm"))
          .sort((a, b) => (a.dateDepart?.getTime() || 0) - (b.dateDepart?.getTime() || 0));

        synchroniserControlesReference();
        majBoutonZeroPN();
        rendreVuePiqueNiques();
        setChargementGlobal(false);
        majEtatTableau();
      } catch (err) {
        setChargementGlobal(false);
        banner.textContent = "⛔ " + err.message;
        banner.style.display = "block";
      }
    }

    function resetFiltresPicnic() {
      document.getElementById("search-picnic").value = "";
      document.getElementById("filter-date-debut").value = "";
      document.getElementById("filter-date-fin").value = "";
      rendreVuePiqueNiques();
    }

    function rendreVuePiqueNiques() {
      const q = (document.getElementById("search-picnic").value || "").trim().toLowerCase();
      const dMin = parseDateSafe(document.getElementById("filter-date-debut").value);
      const dMax = parseDateSafe(document.getElementById("filter-date-fin").value);

      const lignes = sejoursConfirmesData.filter((s) => {
        if (!afficherZeroPN && s.picNicTotal <= 0) return false;
        if (q) {
          const hay = `${s.codeSejour} ${s.guide} ${s.van} ${s.hebergement} ${s.statut} ${s.commentaireY}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (dMin && s.dateFin && s.dateFin < dMin) return false;
        if (dMax && s.dateDepart && s.dateDepart > dMax) return false;
        return true;
      });

      const repartitions = lignes.map((s) => ({ sejour: s, parJour: repartirPicnicsParJour(s) }));

      let minD = null;
      let maxD = null;
      repartitions.forEach(({ sejour, parJour }) => {
        parJour.forEach((_, iso) => {
          const d = parseDateSafe(iso);
          if (!d) return;
          if (!minD || d < minD) minD = d;
          if (!maxD || d > maxD) maxD = d;
        });
        if (sejour.dateDepart && (!minD || sejour.dateDepart < minD)) minD = sejour.dateDepart;
        if (sejour.dateFin && (!maxD || sejour.dateFin > maxD)) maxD = sejour.dateFin;
      });

      const jours = [];
      if (minD && maxD) {
        const cur = new Date(minD);
        while (cur <= maxD) {
          jours.push(new Date(cur));
          cur.setDate(cur.getDate() + 1);
        }
      }

      const totauxParJour = new Map();
      jours.forEach((d) => totauxParJour.set(toIsoDay(d), 0));

      let totalPicnics = 0;
      repartitions.forEach(({ sejour, parJour }) => {
        totalPicnics += sejour.picNicTotal;
        parJour.forEach((val, iso) => {
          if (totauxParJour.has(iso)) totauxParJour.set(iso, totauxParJour.get(iso) + val);
        });
      });

      const now = getDateReference();
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const tomorrowIso = toIsoDay(tomorrow);

      const joursCumul = [];
      for (let i = 0; i < nbCumulJours; i++) {
        const d = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate() + i);
        joursCumul.push({ date: d, iso: toIsoDay(d) });
      }
      const cumulIsoSet = new Set(joursCumul.map((j) => j.iso));
      const finCumul = joursCumul[joursCumul.length - 1].date;

      const prepCumuleeTotal = joursCumul.reduce((acc, j) => acc + (totauxParJour.get(j.iso) || 0), 0);
      currentDisplayedPicnicTotal = prepCumuleeTotal;

      const summaryEl = document.getElementById("ref-date-summary");
      if (summaryEl) {
        summaryEl.textContent = nbCumulJours === 1
          ? `Fenêtre : ${formatCourt(tomorrow)}`
          : `Fenêtre : ${formatCourt(tomorrow)} au ${formatCourt(finCumul)} (${nbCumulJours} j)`;
      }

      const btnJPlus1 = document.getElementById("btn-aller-j1");
      if (btnJPlus1) btnJPlus1.disabled = !jours.some((d) => toIsoDay(d) === tomorrowIso);

      document.getElementById("hero-prep-label").innerHTML = nbCumulJours === 1
        ? `<span>À préparer pour le lendemain (<strong>${formatJourLettre(tomorrow)}</strong>)</span>`
        : `<span>À préparer sur <strong>${nbCumulJours} jours</strong> (<strong>${formatCourt(tomorrow)}</strong> – <strong>${formatCourt(finCumul)}</strong>)</span>`;
      document.getElementById("kpi-picnics-demain").textContent = prepCumuleeTotal;

      document.getElementById("tomorrow-detail-title").innerHTML = nbCumulJours === 1
        ? `Répartition pique-niques <strong>${formatJourLettre(tomorrow)}</strong>`
        : `Répartition cumulée <strong>${formatCourt(tomorrow)} – ${formatCourt(finCumul)}</strong>`;

      const detailsCumul = repartitions
        .map(({ sejour, parJour }) => ({
          sejour,
          parJour,
          qty: joursCumul.reduce((acc, j) => acc + (parJour.get(j.iso) || 0), 0)
        }))
        .filter((item) => item.qty > 0);

      const detailListEl = document.getElementById("tomorrow-detail-list");
      if (detailsCumul.length === 0) {
        detailListEl.innerHTML = `<div class="text-center text-muted small">Aucun pique-nique prévu sur cette période.</div>`;
      } else {
        detailListEl.innerHTML = detailsCumul.map(({ sejour, parJour, qty }) => {
          const estJ1 = estSejourPicnicJ1(sejour);
          const nbAvecPain = Math.max(0, Number(sejour.nbInscrits || 0) + 1);
          const nbSansPain = Math.max(0, Number(sejour.picNicTotal || 0) - nbAvecPain);
          const painsLabel = `${nbAvecPain} avec pains, ${nbSansPain} sans pain`;
          const badgeMode = estJ1 ? `<span class="badge badge-mode-j1">${escapeHtml(painsLabel)}</span>` : "";

          const joursActifsCumul = joursCumul
            .map((j) => ({ date: j.date, q: parJour.get(j.iso) || 0 }))
            .filter((x) => x.q > 0);

          const showCumulBreakdown = nbCumulJours > 1 && joursActifsCumul.length >= 1;
          const verif = getInfosVerificationLpc(sejour, rawHebByCodeMap);
          const badgeVerif = verif.flagged
            ? `<span class="badge badge-check-lpc" data-heb="${escapeHtml(verif.labels.join(" • "))}">À vérifier</span>`
            : "";
          const guideBold = sejour.guide
            ? `<span class="fw-bold text-dark">${escapeHtml(sejour.guide)}</span>`
            : `<span class="fw-bold text-muted fst-italic">Non attribué</span>`;
          const vanLabel = formaterLabelVan(sejour.van);
          const vanHtml = vanLabel !== ""
            ? `<span class="picnic-van-slot fw-bold text-dark">→ ${escapeHtml(vanLabel)}</span>`
            : "";
          const clientsLabel = `${sejour.nbInscrits} client${sejour.nbInscrits > 1 ? "s" : ""} + 1 guide`;

          const itemCoreHtml = `
            <span class="picnic-tomorrow-qty"><strong>${qty}</strong> pique-niques</span>
            <div class="picnic-tomorrow-meta d-flex align-items-center gap-2 flex-wrap">
              ${guideBold}
              <span class="text-secondary">•</span>
              <span class="print-hide-clients text-secondary"><strong>${escapeHtml(clientsLabel)}</strong></span>
              ${vanHtml}
              ${badgeMode}
              ${badgeVerif}
            </div>
          `;

          const commentaireHtml = renderCommentaireBlock(sejour.commentaireY, false);
          const commentEditorHtml = renderCommentButtonAndEditor(sejour);

          if (!showCumulBreakdown) {
            return `<div class="picnic-tomorrow-item">${itemCoreHtml}${commentaireHtml}${commentEditorHtml}</div>`;
          }

          const chipsHtml = joursActifsCumul
            .map((x) => `<span class="picnic-cumul-chip">${formatCourt(x.date)} : <strong>${x.q}</strong></span>`)
            .join("");

          return `
            <div class="picnic-tomorrow-item picnic-tomorrow-item--split">
              <div class="picnic-tomorrow-line">${itemCoreHtml}</div>
              ${commentaireHtml}
              <div class="picnic-cumul-subrow">
                <span class="picnic-cumul-label">Répartition :</span>
                <div class="picnic-cumul-chips">${chipsHtml}</div>
              </div>
              ${commentEditorHtml}
            </div>
          `;
        }).join("");
      }

      rendreControleConfirmation(tomorrowIso, tomorrow);

      const nextDaysGrid = document.getElementById("picnic-next-days-grid");
      if (nextDaysGrid) {
        const prochainsOffsets = [2, 3, 4, 5, 6];
        nextDaysGrid.innerHTML = prochainsOffsets.map((offset) => {
          const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
          const iso = toIsoDay(d);
          const totalJour = totauxParJour.get(iso) || 0;
          const itemsJour = repartitions
            .map(({ sejour, parJour }) => ({ sejour, qty: parJour.get(iso) || 0 }))
            .filter((item) => item.qty > 0);

          const rowsHtml = itemsJour.length === 0
            ? `<div class="text-muted small fst-italic">Aucun pique-nique estimé.</div>`
            : itemsJour.map(({ sejour, qty }) => {
                const verif = getInfosVerificationLpc(sejour, rawHebByCodeMap);
                const badgeVerif = verif.flagged
                  ? `<span class="badge badge-check-lpc" data-heb="${escapeHtml(verif.labels.join(" • "))}">À vérifier</span>`
                  : "";
                const comLine = renderCommentaireBlock(sejour.commentaireY, true);
                return `
                  <div class="picnic-next-day-row">
                    <span class="fw-bold text-primary">${qty} PN</span>
                    <span class="print-hide-sejour d-none fw-semibold text-dark">${escapeHtml(sejour.codeSejour)}</span>
                    <span class="text-secondary">${escapeHtml(sejour.guide || "Non attribué")}</span>
                    ${badgeVerif}
                    ${comLine}
                  </div>
                `;
              }).join("");

          return `
            <div class="picnic-next-day-card">
              <div class="picnic-next-day-top">
                <div class="d-flex align-items-center gap-1 flex-wrap min-w-0">
                  <span class="picnic-next-day-date">${escapeHtml(formatJourCourt(d))}</span>
                  <span class="picnic-next-day-tag">J+${offset}</span>
                  ${renderVerifyPill(iso, true)}
                </div>
                <div class="picnic-next-day-total">${totalJour} <span class="small fw-normal text-secondary">PN</span></div>
              </div>
              <div class="picnic-next-day-items">${rowsHtml}</div>
            </div>
          `;
        }).join("");
      }

      const thead = document.getElementById("picnic-thead");
      const tbody = document.getElementById("picnic-tbody");
      const tfoot = document.getElementById("picnic-tfoot");

      thead.innerHTML = `
        <tr>
          <th>Code séjour</th><th>Départ</th><th>Fin</th><th>Durée</th><th>Clients</th><th>Total PN</th><th>Guide</th>
          ${jours.map((d) => {
            const iso = toIsoDay(d);
            const cls = [
              "picnic-day-col",
              iso === tomorrowIso ? "picnic-day-tomorrow" : "",
              cumulIsoSet.has(iso) ? "picnic-day-cumul" : ""
            ].filter(Boolean).join(" ");
            return `<th class="${cls}">${formatCourt(d)}</th>`;
          }).join("")}
        </tr>
      `;

      if (repartitions.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${STICKY_META_COUNT + jours.length}" class="text-center text-muted py-4">Aucun séjour confirmé correspondant.</td></tr>`;
        tfoot.innerHTML = "";
        return;
      }

      tbody.innerHTML = repartitions.map(({ sejour, parJour }) => {
        const estJ1 = estSejourPicnicJ1(sejour);
        const badgeMode = estJ1 ? `<span class="badge badge-mode-j1 ms-1">J1</span>` : "";
        const verif = getInfosVerificationLpc(sejour, rawHebByCodeMap);
        const badgeVerif = verif.flagged
          ? `<span class="badge badge-check-lpc ms-1" data-heb="${escapeHtml(verif.labels.join(" • "))}">À vérifier</span>`
          : "";
        const hasComment = Boolean(String(sejour.commentaireY || "").trim());
        const commentTableHtml = hasComment
          ? `<div class="picnic-table-comment">💬 ${escapeHtml(sejour.commentaireY)}</div>`
          : "";
        const commentBtnTableHtml = (hasValidConfirmToken() && sejour.rowIndex)
          ? `<button type="button" class="picnic-comment-btn-subtle mt-1 no-print" onclick="ouvrirEditionCommentaire(${sejour.rowIndex}); if (!tableauVisible) { tableauVisible = true; majEtatTableau(); }"><span aria-hidden="true">💬</span><span>${hasComment ? "Modifier" : "Ajouter"}</span></button>`
          : "";

        const cellsJours = jours.map((d) => {
          const iso = toIsoDay(d);
          const val = parJour.get(iso) || 0;
          const cls = [
            val > 0 ? "picnic-cell-val" : "picnic-cell-empty",
            iso === tomorrowIso ? "picnic-cell-tomorrow" : "",
            cumulIsoSet.has(iso) ? "picnic-cell-cumul" : ""
          ].filter(Boolean).join(" ");
          return `<td class="${cls}">${val > 0 ? val : "·"}</td>`;
        }).join("");

        return `
          <tr class="${hasComment ? "picnic-row-has-comment" : ""}">
            <td class="fw-bold text-dark">${escapeHtml(sejour.codeSejour)}${badgeMode}${badgeVerif}</td>
            <td>${formatCourt(sejour.dateDepart)}</td>
            <td>${formatCourt(sejour.dateFin)}</td>
            <td>${escapeHtml(sejour.dureeLabel)}</td>
            <td class="text-center">${sejour.nbInscrits}</td>
            <td class="text-center fw-bold">${sejour.picNicTotal}</td>
            <td>${sejour.guide ? escapeHtml(sejour.guide) : '<span class="text-muted fst-italic">Non attribué</span>'}${commentTableHtml}${commentBtnTableHtml}</td>
            ${cellsJours}
          </tr>
        `;
      }).join("");

      tfoot.innerHTML = `
        <tr class="picnic-total-row">
          <td colspan="5">TOTAL JOURNALIER À PRÉPARER</td>
          <td class="text-center">${totalPicnics}</td>
          <td></td>
          ${jours.map((d) => {
            const iso = toIsoDay(d);
            const cls = [
              "text-center",
              iso === tomorrowIso ? "picnic-cell-tomorrow" : "",
              cumulIsoSet.has(iso) ? "picnic-cell-cumul" : ""
            ].filter(Boolean).join(" ");
            return `<td class="${cls}">${totauxParJour.get(iso) || 0}</td>`;
          }).join("")}
        </tr>
      `;

      if (tableauVisible) requestAnimationFrame(() => appliquerColonnesFigees());
    }

    const lpcTooltipEl = document.getElementById("lpc-tooltip");
    let lpcTooltipPinnedBadge = null;

    function afficherTooltipLpc(badge) {
      if (!lpcTooltipEl || !badge) return;
      const texte = badge.getAttribute("data-heb") || "";
      if (!texte) return;
      lpcTooltipEl.textContent = texte;
      lpcTooltipEl.classList.add("is-visible");
      const rect = badge.getBoundingClientRect();
      const tipRect = lpcTooltipEl.getBoundingClientRect();
      const left = Math.min(window.innerWidth - tipRect.width - 8, Math.max(8, rect.left));
      const top = rect.bottom + 6 + tipRect.height > window.innerHeight
        ? Math.max(8, rect.top - tipRect.height - 6)
        : rect.bottom + 6;
      lpcTooltipEl.style.left = `${left}px`;
      lpcTooltipEl.style.top = `${top}px`;
    }

    function masquerTooltipLpc() {
      if (lpcTooltipEl) lpcTooltipEl.classList.remove("is-visible");
    }

    document.addEventListener("mouseover", (e) => {
      if (lpcTooltipPinnedBadge) return;
      const badge = e.target.closest(".badge-check-lpc[data-heb]");
      if (badge) afficherTooltipLpc(badge);
    });
    document.addEventListener("mouseout", (e) => {
      if (lpcTooltipPinnedBadge) return;
      const badge = e.target.closest(".badge-check-lpc[data-heb]");
      if (badge && !badge.contains(e.relatedTarget)) masquerTooltipLpc();
    });
    document.addEventListener("click", (e) => {
      const badge = e.target.closest(".badge-check-lpc[data-heb]");
      if (!badge) {
        lpcTooltipPinnedBadge = null;
        masquerTooltipLpc();
        return;
      }
      lpcTooltipPinnedBadge = lpcTooltipPinnedBadge === badge ? null : badge;
      if (lpcTooltipPinnedBadge) afficherTooltipLpc(lpcTooltipPinnedBadge);
      else masquerTooltipLpc();
    });
    document.addEventListener("scroll", () => {
      if (lpcTooltipPinnedBadge) afficherTooltipLpc(lpcTooltipPinnedBadge);
      else masquerTooltipLpc();
    }, true);
    window.addEventListener("resize", () => {
      if (tableauVisible) appliquerColonnesFigees();
      if (lpcTooltipPinnedBadge) afficherTooltipLpc(lpcTooltipPinnedBadge);
    });
    document.addEventListener("DOMContentLoaded", () => {
      synchroniserControlesReference();
      chargerPiqueNiques();
    });

    function ouvrirEditionCommentaire(rowIndex) {
      if (!hasValidConfirmToken() || !rowIndex) return;
      editingCommentRowIndex = rowIndex;
      rendreVuePiqueNiques();
    }

    function fermerEditionCommentaire() {
      editingCommentRowIndex = null;
      rendreVuePiqueNiques();
    }

    async function enregistrerCommentaireColY(rowIndex) {
      if (!hasValidConfirmToken() || !rowIndex || savingCommentRowIndex) return;
      const input = document.getElementById(`input-comment-y-${rowIndex}`);
      const commentaire = input ? String(input.value || "").trim() : "";
      const banner = document.getElementById("banner-picnic");
      banner.style.display = "none";
      cacherToast();
      savingCommentRowIndex = true;
      rendreVuePiqueNiques();

      try {
        const url = `${APPS_SCRIPT_URL}?action=savePicnicComment&rowIndex=${encodeURIComponent(rowIndex)}&commentaire=${encodeURIComponent(commentaire)}&token=${encodeURIComponent(getUrlToken())}&_=${Date.now()}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();
        if (data.status !== "success") {
          throw new Error(data.message || "Impossible d'enregistrer le commentaire.");
        }

        sejoursConfirmesData = sejoursConfirmesData.map((s) =>
          s.rowIndex === rowIndex ? { ...s, commentaireY: commentaire } : s
        );
        editingCommentRowIndex = null;
        afficherToast(`Commentaire enregistré en colonne Y (ligne ${rowIndex}).`, "success");
      } catch (err) {
        banner.textContent = "⛔ " + err.message;
        banner.style.display = "block";
      } finally {
        savingCommentRowIndex = false;
        rendreVuePiqueNiques();
      }
    }
