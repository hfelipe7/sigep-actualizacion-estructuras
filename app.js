(() => {
  "use strict";

  const occupiedMessage = "Este cargo ya se encuentra ocupado y aprobado. Si usted es la persona que corresponde a esta posición, comuníquese con la Secretaría de Transformación Digital e Innovación del PRM San Cristóbal.";

  const updateFieldDefinitions = [
    { key: "telefono_celular", label: "Celular principal", kind: "phone", placeholder: "809-000-0000", help: "Número móvil principal de la ficha." },
    { key: "telefono_celular_2", label: "Segundo celular", kind: "phone", placeholder: "809-000-0000", help: "Número móvil alternativo." },
    { key: "telefono_casa", label: "Teléfono residencial", kind: "phone", placeholder: "809-000-0000", help: "Teléfono de residencia." },
    { key: "telefono_otro", label: "Otro teléfono", kind: "phone", placeholder: "809-000-0000", help: "Otro número de contacto." },
    { key: "whassapp", label: "WhatsApp", kind: "phone", placeholder: "809-000-0000", help: "Número utilizado para WhatsApp." },
    { key: "direccion", label: "Dirección", kind: "textarea", placeholder: "Escriba la dirección actual", help: "Dirección de residencia o contacto." },
    { key: "correo_eletronico", label: "Correo electrónico", kind: "email", placeholder: "nombre@ejemplo.com", help: "Correo electrónico de contacto." },
    { key: "instagram", label: "Instagram", kind: "text", placeholder: "Usuario o enlace", help: "Cuenta personal o institucional." },
    { key: "facebook", label: "Facebook", kind: "text", placeholder: "Usuario o enlace", help: "Cuenta o perfil de Facebook." },
    { key: "x", label: "X", kind: "text", placeholder: "Usuario o enlace", help: "Cuenta en X." },
    { key: "tiktok", label: "TikTok", kind: "text", placeholder: "Usuario o enlace", help: "Cuenta en TikTok." },
    { key: "observacion", label: "Observación", kind: "textarea", maxLength: 1000, placeholder: "Escriba la observación que desea agregar o actualizar", help: "Nota adicional relacionada con la ficha. Máximo 1,000 caracteres." }
  ];

  const updateFieldLabels = Object.fromEntries(updateFieldDefinitions.map((field) => [field.key, field.label]));

  const state = {
    currentStep: 1,
    cedula: null,
    identity: null,
    levels: [],
    level: null,
    structures: [],
    selectedStructure: null,
    cargos: [],
    selectedCargo: null,
    currentPositions: [],
    selectedCurrentPosition: null,
    requestMode: null,
    requestedChanges: {},
    correctionDescription: "",
    idempotencyKey: null,
    turnstileSearchToken: null,
    turnstileSubmitToken: null,
    turnstileSearchWidgetId: null,
    turnstileSubmitWidgetId: null
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const config = () => window.SIGEP_CONFIG || {};

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function normalizeDigits(value) {
    return String(value ?? "").replace(/\D/g, "");
  }

  function formatCedulaInput(value) {
    const digits = normalizeDigits(value).slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 10) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 10)}-${digits.slice(10)}`;
  }

  function formatPhoneInput(value) {
    const digits = normalizeDigits(value).slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  function textOrDash(value) {
    const clean = String(value ?? "").trim();
    return clean || "No indicado";
  }

  function setButtonLoading(button, loading, label) {
    if (!button) return;
    if (loading) {
      button.dataset.originalLabel = button.textContent;
      button.textContent = label;
      button.classList.add("loading");
      button.setAttribute("aria-busy", "true");
      button.disabled = true;
    } else {
      button.textContent = button.dataset.originalLabel || button.textContent;
      button.classList.remove("loading");
      button.removeAttribute("aria-busy");
      button.disabled = false;
    }
  }

  function showMessage(message, type = "info") {
    const box = $("#global-message");
    box.className = `message ${type}`;
    box.textContent = message;
    box.hidden = false;
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function clearMessage() {
    const box = $("#global-message");
    box.hidden = true;
    box.textContent = "";
  }

  function ensureConfig() {
    const apiUrl = String(config().publicApiUrl || "").trim();
    if (!apiUrl || apiUrl.includes("PROJECT_REF")) {
      showMessage("El portal todavía no tiene configurada la dirección del servicio de Supabase.", "error");
      return false;
    }
    return true;
  }

  async function callApi(action, payload = {}) {
    if (!ensureConfig()) throw new Error("CONFIGURACION_INCOMPLETA");

    const response = await fetch(config().publicApiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ action, ...payload })
    });

    let data;
    try {
      data = await response.json();
    } catch {
      data = { ok: false, code: "RESPUESTA_INVALIDA", message: "El servicio devolvió una respuesta no válida." };
    }

    if (!response.ok || data.ok === false) {
      const error = new Error(data.message || "No fue posible completar la operación.");
      error.code = data.code || `HTTP_${response.status}`;
      error.status = response.status;
      error.payload = data;
      throw error;
    }

    return data;
  }

  function setProgressMode(mode) {
    const labels = mode === "NUEVO_CARGO"
      ? ["Identidad", "Nivel", "Cargo", "Envío"]
      : ["Identidad", "Acción", "Datos", "Envío"];

    $$(".progress-label").forEach((label, index) => {
      label.textContent = labels[index] || label.textContent;
    });
  }

  function setStep(step) {
    state.currentStep = step;
    $$(".step-panel").forEach((panel) => {
      panel.hidden = Number(panel.dataset.step) !== step;
    });
    $("#success-panel").hidden = true;

    $$(".progress-step").forEach((button) => {
      const number = Number(button.dataset.progress);
      button.classList.toggle("is-active", number === step);
      button.classList.toggle("is-complete", number < step);
      button.setAttribute("aria-disabled", String(number > step));
      if (number === step) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });

    clearMessage();
    const panel = $(`[data-step="${step}"]`);
    if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetTurnstile(kind) {
    if (!window.turnstile) return;
    const widgetId = kind === "search" ? state.turnstileSearchWidgetId : state.turnstileSubmitWidgetId;
    if (widgetId !== null) window.turnstile.reset(widgetId);
    if (kind === "search") state.turnstileSearchToken = null;
    else state.turnstileSubmitToken = null;
  }

  window.onTurnstileLoad = () => {
    const sitekey = String(config().turnstileSiteKey || "").trim();
    if (!sitekey || !window.turnstile) {
      $$(".turnstile-slot").forEach((slot) => { slot.hidden = true; });
      return;
    }

    state.turnstileSearchWidgetId = window.turnstile.render("#turnstile-search", {
      sitekey,
      action: "buscar_identidad",
      theme: "light",
      size: "flexible",
      callback: (token) => { state.turnstileSearchToken = token; },
      "expired-callback": () => { state.turnstileSearchToken = null; },
      "error-callback": () => showMessage("No fue posible completar la verificación de seguridad.", "error")
    });

    state.turnstileSubmitWidgetId = window.turnstile.render("#turnstile-submit", {
      sitekey,
      action: "enviar_solicitud",
      theme: "light",
      size: "flexible",
      callback: (token) => { state.turnstileSubmitToken = token; },
      "expired-callback": () => { state.turnstileSubmitToken = null; },
      "error-callback": () => showMessage("No fue posible completar la verificación de seguridad.", "error")
    });
  };

  function renderIdentityCard(identity) {
    const location = identity.distrito_municipal || identity.municipio;
    const detailItems = [
      ["Provincia", identity.provincia],
      [identity.distrito_municipal ? "Distrito municipal" : "Municipio", location],
      ["Recinto electoral", identity.nombre_recinto_padron],
      ["Código de recinto", identity.codigo_recinto_padron],
      ["Colegio electoral", identity.colegio_electoral]
    ];

    let currentRecinto = "";
    if (identity.mostrar_recinto_anterior_y_vigente && identity.nombre_recinto_vigente) {
      currentRecinto = `
        <div class="detail-item"><span>Recinto vigente relacionado</span><strong>${escapeHtml(identity.nombre_recinto_vigente)}</strong></div>
        <div class="detail-item"><span>Región / zona vigente</span><strong>${escapeHtml([identity.region_vigente, identity.zona_vigente].filter(Boolean).join(" / ") || "No indicada")}</strong></div>`;
    }

    $("#identity-card").innerHTML = `
      <h3 class="identity-name">${escapeHtml(identity.nombre_completo)}</h3>
      <p class="identity-mask">Cédula ${escapeHtml(identity.cedula_enmascarada)}</p>
      <div class="detail-grid">
        ${detailItems.map(([label, value]) => `<div class="detail-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(textOrDash(value))}</strong></div>`).join("")}
        ${currentRecinto}
      </div>
      ${identity.aviso_recinto ? `<div class="recinto-warning">${escapeHtml(identity.aviso_recinto)}</div>` : ""}
    `;
  }

  function currentPositionLocation(position) {
    const parts = [
      position.municipio,
      position.distrito_municipal,
      position.circunscripcion ? `Circunscripción ${position.circunscripcion}` : null,
      position.region ? `Región ${position.region}` : null,
      position.zona ? `Zona ${position.zona}` : null,
      position.descripcion_recinto
    ].filter(Boolean);
    return parts.join(" · ") || position.estructura_nombre || "Ubicación no indicada";
  }

  function positionSummaryHtml(position) {
    return `
      <p><strong>Cargo:</strong> ${escapeHtml(position.cargo)}</p>
      <p><strong>Nivel:</strong> ${escapeHtml(position.nivel_etiqueta || position.nivel_solicitado)}</p>
      <p><strong>Estructura:</strong> ${escapeHtml(position.estructura_nombre)}</p>
      <p><strong>Ubicación:</strong> ${escapeHtml(currentPositionLocation(position))}</p>`;
  }

  function selectCurrentPosition(idRegistro) {
    const position = state.currentPositions.find((item) => item.id_registro === idRegistro) || null;
    if (!position) return;
    state.selectedCurrentPosition = position;

    $$('[data-position-id]').forEach((button) => {
      const selected = button.dataset.positionId === idRegistro;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
      const marker = $(".current-position-selected", button);
      if (marker) marker.hidden = !selected;
    });
  }

  function enableNewRequestSelection() {
    state.requestMode = "NUEVO_CARGO";
    state.requestedChanges = {};
    state.correctionDescription = "";
    state.idempotencyKey = null;
    setProgressMode("NUEVO_CARGO");

    const section = $("#new-position-section");
    section.hidden = false;
    $("#existing-position-back-row").hidden = true;
    $("#level-select").disabled = false;
    $("#level-continue").disabled = false;
    $("#new-position-flow").hidden = false;
    $("#existing-position-flow").hidden = true;
    $("#level-select").focus();
    section.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function beginExistingPositionAction(mode) {
    if (!state.selectedCurrentPosition) {
      showMessage("Seleccione la ficha que desea gestionar.", "warning");
      return;
    }

    state.requestMode = mode;
    state.requestedChanges = {};
    state.correctionDescription = "";
    state.idempotencyKey = null;
    setProgressMode(mode);
    renderExistingPositionFlow();
    setStep(3);
  }

  function renderCurrentPositions(identity) {
    const card = $("#current-positions-card");
    const newPositionSection = $("#new-position-section");
    const existingBackRow = $("#existing-position-back-row");
    const positions = Array.isArray(identity.fichas_actuales)
      ? identity.fichas_actuales
      : Array.isArray(identity.cargos_actuales)
        ? identity.cargos_actuales
        : [];

    state.currentPositions = positions;
    state.selectedCurrentPosition = positions[0] || null;
    state.requestMode = positions.length ? null : "NUEVO_CARGO";
    state.requestedChanges = {};
    state.correctionDescription = "";
    card.hidden = true;
    card.innerHTML = "";
    newPositionSection.hidden = false;
    existingBackRow.hidden = true;
    $("#level-select").disabled = false;
    $("#level-continue").disabled = false;

    if (identity.consulta_fichas_actuales_ok === false && identity.consulta_cargos_actuales_ok === false) {
      card.className = "current-positions-card is-warning";
      card.innerHTML = `
        <h3>No fue posible verificar cargos actuales</h3>
        <p>La identidad fue localizada, pero la consulta de fichas registradas no estuvo disponible. Puede continuar con una solicitud de nuevo cargo.</p>`;
      card.hidden = false;
      setProgressMode("NUEVO_CARGO");
      return;
    }

    if (positions.length === 0) {
      setProgressMode("NUEVO_CARGO");
      return;
    }

    $("#level-select").value = "";
    newPositionSection.hidden = true;
    existingBackRow.hidden = false;
    setProgressMode("ACCION");

    const items = positions.map((position, index) => `
      <button type="button" class="current-position-item${index === 0 ? " is-selected" : ""}"
        data-position-id="${escapeHtml(position.id_registro)}" aria-pressed="${index === 0 ? "true" : "false"}">
        <span class="current-position-selected" ${index === 0 ? "" : "hidden"}>Seleccionada</span>
        <strong>${escapeHtml(position.cargo)}</strong>
        <span>${escapeHtml(position.nivel_etiqueta || position.nivel_solicitado)} · ${escapeHtml(position.estructura_nombre)}</span>
        <small>${escapeHtml(currentPositionLocation(position))}</small>
      </button>`).join("");

    card.className = "current-positions-card";
    card.innerHTML = `
      <div class="current-positions-heading">
        <span class="current-positions-badge" aria-hidden="true">✓</span>
        <div>
          <p class="eyebrow">Registro territorial localizado</p>
          <h3>Usted ya figura en SIGEP</h3>
        </div>
      </div>
      <p>SIGEP encontró ${positions.length} cargo${positions.length === 1 ? "" : "s"} registrado${positions.length === 1 ? "" : "s"} a su nombre.</p>
      ${positions.length > 1 ? '<p class="position-selection-help">Seleccione la ficha sobre la cual desea actualizar datos o reportar una corrección.</p>' : ""}
      <div class="current-position-list" role="group" aria-label="Fichas actuales">${items}</div>
      <div class="current-position-notice">
        <strong>No necesita enviar otra solicitud si esta información es correcta.</strong>
        <span>Utilice una de las opciones siguientes únicamente cuando corresponda.</span>
      </div>
      <div class="position-actions" aria-label="Opciones para la ficha actual">
        <button class="primary-button" data-current-action="ACTUALIZACION_DATOS" type="button">Actualizar datos</button>
        <button class="secondary-button" data-current-action="CORRECCION_FICHA" type="button">Reportar una corrección</button>
        <button class="secondary-button" data-current-action="NUEVO_CARGO" type="button">Solicitar otro cargo</button>
      </div>`;
    card.hidden = false;

    $$('[data-position-id]', card).forEach((button) => {
      button.addEventListener("click", () => selectCurrentPosition(button.dataset.positionId));
    });

    $$('[data-current-action]', card).forEach((button) => {
      button.addEventListener("click", () => {
        const action = button.dataset.currentAction;
        if (action === "NUEVO_CARGO") enableNewRequestSelection();
        else beginExistingPositionAction(action);
      });
    });
  }

  function renderUpdateFields() {
    const container = $("#update-fields-grid");
    container.innerHTML = updateFieldDefinitions.map((field) => {
      const maxLength = field.maxLength
        ?? (field.kind === "textarea" ? 500 : field.kind === "email" ? 254 : 200);
      const input = field.kind === "textarea"
        ? `<textarea data-update-input="${field.key}" id="update-${field.key}" maxlength="${maxLength}" placeholder="${escapeHtml(field.placeholder)}" rows="${field.key === "observacion" ? "5" : "3"}"></textarea>`
        : `<input data-update-input="${field.key}" id="update-${field.key}" type="${field.kind === "email" ? "email" : "text"}" ${field.kind === "phone" ? 'inputmode="numeric" maxlength="14"' : `maxlength="${maxLength}"`} placeholder="${escapeHtml(field.placeholder)}">`;

      return `
        <article class="update-field-card" data-update-card="${field.key}">
          <label class="update-field-toggle" for="select-${field.key}">
            <input data-update-field="${field.key}" id="select-${field.key}" type="checkbox">
            <span><strong>${escapeHtml(field.label)}</strong><small>${escapeHtml(field.help)}</small></span>
          </label>
          <div class="update-field-entry" hidden>
            <label for="update-${field.key}">Nuevo valor</label>
            ${input}
            <label class="clear-field-row" for="clear-${field.key}">
              <input data-clear-field="${field.key}" id="clear-${field.key}" type="checkbox">
              <span>Eliminar el valor actual y dejar este campo vacío</span>
            </label>
          </div>
        </article>`;
    }).join("");

    $$('[data-update-field]', container).forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        const card = checkbox.closest("[data-update-card]");
        const entry = $(".update-field-entry", card);
        entry.hidden = !checkbox.checked;
        if (checkbox.checked) $("[data-update-input]", card)?.focus();
      });
    });

    $$('[data-clear-field]', container).forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        const card = checkbox.closest("[data-update-card]");
        const input = $("[data-update-input]", card);
        input.disabled = checkbox.checked;
        if (checkbox.checked) input.value = "";
        else input.focus();
      });
    });

    updateFieldDefinitions.filter((field) => field.kind === "phone").forEach((field) => {
      const input = $(`[data-update-input="${field.key}"]`, container);
      input?.addEventListener("input", (event) => { event.target.value = formatPhoneInput(event.target.value); });
    });
  }

  function renderExistingPositionFlow() {
    const position = state.selectedCurrentPosition;
    if (!position) return;

    $("#new-position-flow").hidden = true;
    $("#existing-position-flow").hidden = false;
    $("#existing-position-summary").innerHTML = `
      <h3>Ficha seleccionada</h3>
      ${positionSummaryHtml(position)}`;

    const updateMode = state.requestMode === "ACTUALIZACION_DATOS";
    $("#update-fields-panel").hidden = !updateMode;
    $("#correction-panel").hidden = updateMode;
    $("#step3-title").textContent = updateMode ? "Actualizar datos de la ficha" : "Reportar una corrección";
    $("#step-3 .section-heading p").textContent = updateMode
      ? "Seleccione únicamente los datos de contacto o redes que necesita cambiar."
      : "Describa el error de identidad, cargo, estructura o territorio que debe ser revisado.";

    if (updateMode) renderUpdateFields();
    else $("#correction-description").value = "";
  }

  function collectRequestedChanges() {
    const changes = {};
    const selected = $$('[data-update-field]:checked', $("#update-fields-grid"));

    if (selected.length === 0) {
      showMessage("Seleccione al menos un campo que desea actualizar.", "warning");
      return null;
    }

    for (const checkbox of selected) {
      const key = checkbox.dataset.updateField;
      const card = checkbox.closest("[data-update-card]");
      const clearField = $("[data-clear-field]", card)?.checked;
      const input = $("[data-update-input]", card);
      const definition = updateFieldDefinitions.find((field) => field.key === key);

      if (clearField) {
        changes[key] = null;
        continue;
      }

      const raw = String(input?.value ?? "").trim();
      if (!raw) {
        showMessage(`Introduzca el nuevo valor para ${definition?.label || key}, o marque la opción para dejarlo vacío.`, "warning");
        input?.focus();
        return null;
      }

      if (definition?.kind === "phone") {
        const digits = normalizeDigits(raw);
        if (digits.length !== 10) {
          showMessage(`${definition.label} debe contener 10 dígitos.`, "error");
          input?.focus();
          return null;
        }
        changes[key] = digits;
      } else if (definition?.kind === "email") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
          showMessage("Introduzca un correo electrónico válido.", "error");
          input?.focus();
          return null;
        }
        changes[key] = raw;
      } else {
        changes[key] = raw;
      }
    }

    return changes;
  }

  async function loadLevels() {
    try {
      const result = await callApi("listar_niveles");
      state.levels = Array.isArray(result.data) ? result.data : [];
      const select = $("#level-select");
      select.innerHTML = '<option value="">Seleccione un nivel</option>' + state.levels
        .sort((a, b) => Number(a.orden_nivel) - Number(b.orden_nivel))
        .map((level) => `<option value="${escapeHtml(level.nivel_solicitado)}">${escapeHtml(level.etiqueta_portal)}</option>`)
        .join("");
    } catch (error) {
      showMessage(error.message, "error");
    }
  }

  function structureLabel(item) {
    const level = item.nivel_solicitado;
    if (level === "PROVINCIA") return item.estructura_nombre || "Provincia de San Cristóbal";
    if (level === "CIRCUNSCRIPCION") return item.circunscripcion ? `Circunscripción ${item.circunscripcion}` : item.estructura_nombre;
    if (level === "MUNICIPIO") return item.municipio || item.estructura_nombre;
    if (level === "DISTRITO_MUNICIPAL") return item.distrito_municipal || item.estructura_nombre;
    if (level === "REGION") return `${item.municipio || "Municipio"} · Región ${item.region || ""}`;
    if (level === "ZONA") return `${item.zona ? `Zona ${item.zona}` : "Zona"} · ${item.descripcion_recinto || item.estructura_nombre}`;
    return item.estructura_nombre;
  }

  function uniqueBy(items, keyFn) {
    const map = new Map();
    items.forEach((item) => {
      const key = keyFn(item);
      if (!map.has(key)) map.set(key, item);
    });
    return Array.from(map.values());
  }

  function addSelectField(container, { id, label, options, placeholder, onChange, fullWidth = false }) {
    const wrapper = document.createElement("div");
    if (fullWidth) wrapper.className = "full-width";
    const labelElement = document.createElement("label");
    labelElement.htmlFor = id;
    labelElement.textContent = label;
    const select = document.createElement("select");
    select.id = id;
    select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` + options.map((option) =>
      `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`
    ).join("");
    select.addEventListener("change", onChange);
    wrapper.append(labelElement, select);
    container.appendChild(wrapper);
    return select;
  }

  function clearCargoSelection() {
    state.selectedStructure = null;
    state.cargos = [];
    state.selectedCargo = null;
    $("#cargo-block").hidden = true;
    $("#cargo-select").innerHTML = '<option value="">Seleccione un cargo</option>';
    $("#selection-summary").hidden = true;
    $("#selection-summary").innerHTML = "";
  }

  async function selectStructure(structureCode) {
    clearMessage();
    state.selectedStructure = state.structures.find((item) => item.estructura_codigo === structureCode) || null;
    state.selectedCargo = null;
    if (!state.selectedStructure) {
      $("#cargo-block").hidden = true;
      return;
    }

    const cargoSelect = $("#cargo-select");
    cargoSelect.innerHTML = '<option value="">Cargando cargos...</option>';
    cargoSelect.disabled = true;
    $("#cargo-block").hidden = false;

    try {
      const result = await callApi("listar_cargos", { estructuraCodigo: structureCode });
      state.cargos = Array.isArray(result.data) ? result.data : [];
      const availableCount = state.cargos.filter((cargo) => cargo.disponible).length;
      cargoSelect.innerHTML = '<option value="">Seleccione un cargo</option>' + state.cargos.map((cargo) => {
        const disabled = cargo.disponible ? "" : " disabled";
        const suffix = cargo.disponible ? "" : " — Ocupado";
        return `<option value="${escapeHtml(cargo.id_registro)}"${disabled}>${escapeHtml(cargo.cargo_etiqueta + suffix)}</option>`;
      }).join("");
      cargoSelect.disabled = availableCount === 0;
      $("#cargo-availability").className = `inline-note ${availableCount === 0 ? "warning" : ""}`;
      $("#cargo-availability").textContent = availableCount === 0
        ? occupiedMessage
        : `${availableCount} cargo${availableCount === 1 ? "" : "s"} disponible${availableCount === 1 ? "" : "s"} en esta estructura.`;
    } catch (error) {
      cargoSelect.innerHTML = '<option value="">No fue posible cargar los cargos</option>';
      $("#cargo-availability").className = "inline-note error";
      $("#cargo-availability").textContent = error.message;
    }
  }

  function renderBasicStructureSelector(label, placeholder) {
    const container = $("#structure-fields");
    addSelectField(container, {
      id: "structure-select",
      label,
      placeholder,
      fullWidth: true,
      options: state.structures.map((item) => ({ value: item.estructura_codigo, label: structureLabel(item) })),
      onChange: (event) => selectStructure(event.target.value)
    });

    if (state.structures.length === 1) {
      const select = $("#structure-select");
      select.value = state.structures[0].estructura_codigo;
      selectStructure(select.value);
    }
  }

  function renderRegionSelectors() {
    const container = $("#structure-fields");
    const municipalities = uniqueBy(state.structures.filter((item) => item.municipio), (item) => item.municipio)
      .sort((a, b) => a.municipio.localeCompare(b.municipio, "es"));

    addSelectField(container, {
      id: "municipality-select",
      label: "Municipio",
      placeholder: "Seleccione un municipio",
      options: municipalities.map((item) => ({ value: item.municipio, label: item.municipio })),
      onChange: (event) => {
        clearCargoSelection();
        const previous = $("#region-select")?.parentElement;
        if (previous) previous.remove();
        const filtered = state.structures.filter((item) => item.municipio === event.target.value);
        addSelectField(container, {
          id: "region-select",
          label: "Región",
          placeholder: "Seleccione una región",
          options: filtered.map((item) => ({ value: item.estructura_codigo, label: `Región ${item.region}` })),
          onChange: (regionEvent) => selectStructure(regionEvent.target.value)
        });
      }
    });
  }

  function renderZoneSelectors() {
    const container = $("#structure-fields");
    const demarcations = uniqueBy(state.structures, (item) => item.distrito_municipal ? `D|${item.distrito_municipal}` : `M|${item.municipio}`)
      .sort((a, b) => (a.distrito_municipal || a.municipio || "").localeCompare(b.distrito_municipal || b.municipio || "", "es"));

    addSelectField(container, {
      id: "demarcation-select",
      label: "Municipio o distrito municipal",
      placeholder: "Seleccione una demarcación",
      fullWidth: true,
      options: demarcations.map((item) => {
        const isDistrict = Boolean(item.distrito_municipal);
        const name = item.distrito_municipal || item.municipio;
        return { value: `${isDistrict ? "D" : "M"}|${name}`, label: `${name}${isDistrict ? " (Distrito Municipal)" : ""}` };
      }),
      onChange: (event) => {
        clearCargoSelection();
        ["zone-region-select", "zone-select"].forEach((id) => { const el = $(`#${id}`); if (el) el.parentElement.remove(); });
        const [type, name] = event.target.value.split("|");
        let filtered = state.structures.filter((item) => type === "D" ? item.distrito_municipal === name : !item.distrito_municipal && item.municipio === name);
        const regions = uniqueBy(filtered.filter((item) => item.region), (item) => item.region)
          .sort((a, b) => String(a.region).localeCompare(String(b.region), "es", { numeric: true }));

        const renderZones = (zoneItems) => {
          const existing = $("#zone-select");
          if (existing) existing.parentElement.remove();
          addSelectField(container, {
            id: "zone-select",
            label: "Zona y recinto",
            placeholder: "Seleccione una zona",
            fullWidth: true,
            options: zoneItems.map((item) => ({ value: item.estructura_codigo, label: structureLabel(item) })),
            onChange: (zoneEvent) => selectStructure(zoneEvent.target.value)
          });
        };

        if (regions.length > 0) {
          addSelectField(container, {
            id: "zone-region-select",
            label: "Región",
            placeholder: "Seleccione una región",
            options: regions.map((item) => ({ value: String(item.region), label: `Región ${item.region}` })),
            onChange: (regionEvent) => renderZones(filtered.filter((item) => String(item.region) === regionEvent.target.value))
          });
        } else {
          renderZones(filtered);
        }
      }
    });
  }

  async function loadStructures() {
    const container = $("#structure-fields");
    container.innerHTML = "";
    clearCargoSelection();
    container.innerHTML = '<p class="full-width muted">Cargando estructuras...</p>';

    try {
      const result = await callApi("listar_estructuras", { nivel: state.level });
      state.structures = Array.isArray(result.data) ? result.data : [];
      container.innerHTML = "";

      if (state.structures.length === 0) {
        container.innerHTML = '<div class="message warning full-width">No existen estructuras activas para este nivel.</div>';
        return;
      }

      switch (state.level) {
        case "PROVINCIA": renderBasicStructureSelector("Estructura provincial", "Seleccione la estructura provincial"); break;
        case "CIRCUNSCRIPCION": renderBasicStructureSelector("Circunscripción", "Seleccione una circunscripción"); break;
        case "MUNICIPIO": renderBasicStructureSelector("Municipio", "Seleccione un municipio"); break;
        case "DISTRITO_MUNICIPAL": renderBasicStructureSelector("Distrito municipal", "Seleccione un distrito municipal"); break;
        case "REGION": renderRegionSelectors(); break;
        case "ZONA": renderZoneSelectors(); break;
        default: container.innerHTML = '<div class="message error full-width">Nivel no reconocido.</div>';
      }
    } catch (error) {
      container.innerHTML = `<div class="message error full-width">${escapeHtml(error.message)}</div>`;
    }
  }

  function renderSelectionSummary() {
    const structure = state.selectedStructure;
    const cargo = state.selectedCargo;
    if (!structure || !cargo) {
      $("#selection-summary").hidden = true;
      return;
    }
    const locationParts = [structure.municipio, structure.distrito_municipal, structure.region ? `Región ${structure.region}` : null, structure.zona ? `Zona ${structure.zona}` : null].filter(Boolean);
    $("#selection-summary").innerHTML = `
      <h3>Selección actual</h3>
      <p><strong>Nivel:</strong> ${escapeHtml(state.levels.find((item) => item.nivel_solicitado === state.level)?.etiqueta_portal || state.level)}</p>
      <p><strong>Estructura:</strong> ${escapeHtml(structure.estructura_nombre)}</p>
      ${locationParts.length ? `<p><strong>Ubicación:</strong> ${escapeHtml(locationParts.join(" · "))}</p>` : ""}
      ${structure.descripcion_recinto ? `<p><strong>Recinto:</strong> ${escapeHtml(structure.descripcion_recinto)}</p>` : ""}
      <p><strong>Cargo:</strong> ${escapeHtml(cargo.cargo_etiqueta)}</p>
      ${cargo.seccion_titulo ? `<p class="public-section-message"><strong>Secci\u00f3n:</strong> ${escapeHtml(cargo.seccion_titulo)}</p>` : ""}
    `;
    $("#selection-summary").hidden = false;
  }

  function renderFinalSummary() {
    if (state.requestMode === "NUEVO_CARGO") {
      const structure = state.selectedStructure;
      const cargo = state.selectedCargo;
      $("#step4-title").textContent = "Confirme su celular y envíe";
      $("#step4-description").textContent = "La administración podrá utilizar este número para validar la solicitud de nuevo cargo.";
      $("#purpose-consent-text").textContent = "Autorizo el uso de estos datos exclusivamente para revisar esta solicitud de integración territorial.";
      $("#final-summary").innerHTML = `
        <h3>${escapeHtml(state.identity?.nombre_completo || "Solicitante")}</h3>
        <p><strong>Gestión:</strong> Solicitar otro cargo</p>
        <p><strong>Cédula:</strong> ${escapeHtml(state.identity?.cedula_enmascarada || "")}</p>
        <p><strong>Estructura:</strong> ${escapeHtml(structure?.estructura_nombre || "")}</p>
        <p><strong>Cargo:</strong> ${escapeHtml(cargo?.cargo_etiqueta || "")}</p>
        ${cargo?.seccion_titulo ? `<p class="public-section-message"><strong>Secci\u00f3n:</strong> ${escapeHtml(cargo.seccion_titulo)}</p>` : ""}`;
      return;
    }

    const position = state.selectedCurrentPosition;
    const updateMode = state.requestMode === "ACTUALIZACION_DATOS";
    $("#step4-title").textContent = updateMode ? "Envíe la actualización de datos" : "Envíe el reporte de corrección";
    $("#step4-description").textContent = "Indique un celular de contacto. La ficha no se modificará hasta que la administración revise la solicitud.";
    $("#purpose-consent-text").textContent = updateMode
      ? "Autorizo el uso de la información suministrada para revisar esta actualización de datos."
      : "Autorizo el uso de la información suministrada para revisar este reporte de corrección.";

    const additional = updateMode
      ? `<p><strong>Campos seleccionados:</strong> ${escapeHtml(Object.keys(state.requestedChanges).map((key) => updateFieldLabels[key] || key).join(", "))}</p>`
      : `<div class="correction-preview"><strong>Corrección reportada:</strong><p>${escapeHtml(state.correctionDescription)}</p></div>`;

    $("#final-summary").innerHTML = `
      <h3>${escapeHtml(state.identity?.nombre_completo || "Solicitante")}</h3>
      <p><strong>Gestión:</strong> ${updateMode ? "Actualizar datos" : "Reportar una corrección"}</p>
      ${positionSummaryHtml(position)}
      ${additional}`;
  }

  function resetAll() {
    Object.assign(state, {
      currentStep: 1,
      cedula: null,
      identity: null,
      level: null,
      structures: [],
      selectedStructure: null,
      cargos: [],
      selectedCargo: null,
      currentPositions: [],
      selectedCurrentPosition: null,
      requestMode: null,
      requestedChanges: {},
      correctionDescription: "",
      idempotencyKey: null,
      turnstileSearchToken: null,
      turnstileSubmitToken: null
    });
    $("#identity-form").reset();
    $("#submission-form").reset();
    $("#level-select").value = "";
    $("#level-select").disabled = false;
    $("#level-continue").disabled = false;
    $("#current-positions-card").hidden = true;
    $("#current-positions-card").innerHTML = "";
    $("#new-position-section").hidden = false;
    $("#existing-position-back-row").hidden = true;
    $("#new-position-flow").hidden = false;
    $("#existing-position-flow").hidden = true;
    $("#update-fields-grid").innerHTML = "";
    $("#correction-description").value = "";
    $("#structure-fields").innerHTML = "";
    clearCargoSelection();
    resetTurnstile("search");
    resetTurnstile("submit");
    setProgressMode("NUEVO_CARGO");
    setStep(1);
  }

  async function handleIdentitySubmit(event) {
    event.preventDefault();
    clearMessage();
    const input = $("#cedula");
    const cedula = normalizeDigits(input.value);
    input.setAttribute("aria-invalid", String(cedula.length !== 11));
    if (cedula.length !== 11) {
      showMessage("Introduzca una cédula válida de 11 dígitos.", "error");
      input.focus();
      return;
    }

    if (config().turnstileSiteKey && !state.turnstileSearchToken) {
      showMessage("Complete la verificación de seguridad antes de buscar.", "warning");
      return;
    }

    const button = $("#identity-submit");
    setButtonLoading(button, true, "Buscando");
    try {
      const result = await callApi("buscar_identidad", { cedula, turnstileToken: state.turnstileSearchToken });
      const identity = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!identity?.encontrada) throw new Error("No fue posible localizar esta cédula en la fuente electoral disponible.");
      state.cedula = cedula;
      state.identity = identity;
      input.value = "";
      renderIdentityCard(identity);
      renderCurrentPositions(identity);
      setStep(2);
      resetTurnstile("search");
    } catch (error) {
      showMessage(error.message, error.status === 429 ? "warning" : "error");
      resetTurnstile("search");
    } finally {
      setButtonLoading(button, false);
    }
  }

  async function handleSubmission(event) {
    event.preventDefault();
    clearMessage();
    const phone = normalizeDigits($("#phone").value);
    const phoneConfirm = normalizeDigits($("#phone-confirm").value);

    if (phone.length !== 10) {
      showMessage("Introduzca un número de celular válido de 10 dígitos.", "error");
      return;
    }
    if (phone !== phoneConfirm) {
      showMessage("El número de celular y su confirmación no coinciden.", "error");
      return;
    }
    if (!$("#purpose-consent").checked) {
      showMessage("Debe aceptar la finalidad institucional del formulario.", "warning");
      return;
    }
    if (config().turnstileSiteKey && !state.turnstileSubmitToken) {
      showMessage("Complete la verificación de seguridad antes de enviar.", "warning");
      return;
    }

    if (!state.idempotencyKey) state.idempotencyKey = crypto.randomUUID();
    const button = $("#submission-submit");
    setButtonLoading(button, true, "Enviando");

    try {
      let result;

      if (state.requestMode === "NUEVO_CARGO") {
        result = await callApi("enviar_solicitud", {
          cedula: state.cedula,
          nivel: state.level,
          estructuraCodigo: state.selectedStructure.estructura_codigo,
          idRegistro: state.selectedCargo.id_registro,
          telefono: phone,
          telefonoConfirmacion: phoneConfirm,
          idempotencyKey: state.idempotencyKey,
          turnstileToken: state.turnstileSubmitToken,
          versionFormulario: config().portalVersion || "1.3.0"
        });
      } else {
        result = await callApi("enviar_solicitud_ficha_actual", {
          cedula: state.cedula,
          idRegistro: state.selectedCurrentPosition?.id_registro,
          tipoSolicitud: state.requestMode,
          cambiosSolicitados: state.requestedChanges,
          descripcionCorreccion: state.correctionDescription || null,
          telefonoContacto: phone,
          idempotencyKey: state.idempotencyKey,
          turnstileToken: state.turnstileSubmitToken,
          versionFormulario: config().portalVersion || "1.3.0"
        });
      }

      const data = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!data?.ok) {
        const error = new Error(data?.mensaje || "No fue posible registrar la solicitud.");
        error.code = data?.codigo_resultado;
        throw error;
      }

      $$(".step-panel").forEach((panel) => { panel.hidden = true; });
      $$(".progress-step").forEach((item) => { item.classList.add("is-complete"); item.classList.remove("is-active"); });
      $("#success-panel").hidden = false;
      $("#success-message").textContent = data.mensaje;
      $("#success-reference").textContent = data.solicitud_public_id;
      $("#success-note").textContent = state.requestMode === "NUEVO_CARGO"
        ? "Conserve esta referencia. El envío no ocupa automáticamente el cargo; primero debe ser revisado y aprobado."
        : "Conserve esta referencia. La ficha actual no se modificó automáticamente; la administración debe revisar la solicitud.";
      $("#success-panel").scrollIntoView({ behavior: "smooth", block: "start" });
      resetTurnstile("submit");
    } catch (error) {
      if (error.code === "CARGO_OCUPADO" && state.requestMode === "NUEVO_CARGO") {
        showMessage(occupiedMessage, "warning");
        await selectStructure(state.selectedStructure.estructura_codigo);
        setStep(3);
      } else {
        showMessage(error.message, error.status === 429 ? "warning" : "error");
      }
      resetTurnstile("submit");
    } finally {
      setButtonLoading(button, false);
    }
  }

  function bindEvents() {
    $("#cedula").addEventListener("input", (event) => { event.target.value = formatCedulaInput(event.target.value); });
    ["#phone", "#phone-confirm"].forEach((selector) => {
      $(selector).addEventListener("input", (event) => { event.target.value = formatPhoneInput(event.target.value); });
    });

    $("#identity-form").addEventListener("submit", handleIdentitySubmit);
    $("#submission-form").addEventListener("submit", handleSubmission);

    $("#level-continue").addEventListener("click", async () => {
      const level = $("#level-select").value;
      if (!level) {
        showMessage("Seleccione un nivel territorial.", "warning");
        return;
      }
      state.requestMode = "NUEVO_CARGO";
      state.level = level;
      state.idempotencyKey = null;
      setProgressMode("NUEVO_CARGO");
      $("#new-position-flow").hidden = false;
      $("#existing-position-flow").hidden = true;
      $("#step3-title").textContent = "Seleccione estructura y cargo";
      $("#step-3 .section-heading p").textContent = "Los desplegables se construyen con las estructuras y cargos vigentes de SIGEP.";
      setStep(3);
      await loadStructures();
    });

    $("#cargo-select").addEventListener("change", (event) => {
      state.selectedCargo = state.cargos.find((cargo) => cargo.id_registro === event.target.value) || null;
      renderSelectionSummary();
    });

    $("#cargo-continue").addEventListener("click", () => {
      if (!state.selectedStructure) {
        showMessage("Seleccione una estructura territorial.", "warning");
        return;
      }
      if (!state.selectedCargo?.disponible) {
        showMessage(state.selectedCargo ? occupiedMessage : "Seleccione un cargo disponible.", "warning");
        return;
      }
      renderFinalSummary();
      setStep(4);
    });

    $("#existing-action-back").addEventListener("click", () => {
      state.requestMode = null;
      state.requestedChanges = {};
      state.correctionDescription = "";
      state.idempotencyKey = null;
      setProgressMode("ACCION");
      setStep(2);
    });

    $("#existing-action-continue").addEventListener("click", () => {
      if (state.requestMode === "ACTUALIZACION_DATOS") {
        const changes = collectRequestedChanges();
        if (!changes) return;
        state.requestedChanges = changes;
        state.correctionDescription = "";
      } else if (state.requestMode === "CORRECCION_FICHA") {
        const description = String($("#correction-description").value || "").trim();
        if (description.length < 10) {
          showMessage("Explique la corrección solicitada con al menos 10 caracteres.", "warning");
          $("#correction-description").focus();
          return;
        }
        state.correctionDescription = description;
        state.requestedChanges = {};
      } else {
        showMessage("Seleccione una acción para la ficha actual.", "warning");
        return;
      }

      state.idempotencyKey = null;
      renderFinalSummary();
      setStep(4);
    });

    $$('[data-back]').forEach((button) => button.addEventListener("click", () => setStep(Number(button.dataset.back))));
    $("#new-request").addEventListener("click", resetAll);
  }

  document.addEventListener("DOMContentLoaded", async () => {
    $("#version-label").textContent = `Versión ${config().portalVersion || "1.3.0"}`;
    setProgressMode("NUEVO_CARGO");
    bindEvents();
    if (ensureConfig()) await loadLevels();
  });
})();
