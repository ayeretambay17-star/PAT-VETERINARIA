const loginScreen = document.getElementById("loginScreen");
const appShell = document.getElementById("appShell");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const emptyData = () => ({ clientes: [], mascotas: [], productos: [], ventas: [] });

let data = emptyData();
let supabaseClient = null;
let currentUserId = null;
let activatingUserId = null;
let rememberSession = false;
let editing = null;
let currentType = null;
let toastTimer = null;

const authStorageKey = "patitas-supabase-auth";
rememberSession = Boolean(localStorage.getItem(authStorageKey));

const authStorage = {
  getItem(key) {
    const persistentValue = localStorage.getItem(key);
    return persistentValue || sessionStorage.getItem(key);
  },
  setItem(key, value) {
    const preferredStorage = rememberSession ? localStorage : sessionStorage;
    const otherStorage = rememberSession ? sessionStorage : localStorage;
    otherStorage.removeItem(key);
    preferredStorage.setItem(key, value);
  },
  removeItem(key) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
};

function isSupabaseConfigured() {
  const config = window.PATITAS_SUPABASE_CONFIG;
  return Boolean(
    window.supabase &&
    config &&
    /^https:\/\/.+\.supabase\.co\/?$/.test(config.url) &&
    config.anonKey &&
    !config.anonKey.includes("TU_CLAVE")
  );
}

if (isSupabaseConfigured()) {
  supabaseClient = window.supabase.createClient(
    window.PATITAS_SUPABASE_CONFIG.url,
    window.PATITAS_SUPABASE_CONFIG.anonKey,
    {
      auth: {
        storage: authStorage,
        storageKey: authStorageKey,
        persistSession: true,
        autoRefreshToken: true
      }
    }
  );

  fetch(window.PATITAS_SUPABASE_CONFIG.url + "/rest/v1/", {
    headers: { apikey: window.PATITAS_SUPABASE_CONFIG.anonKey }
  }).then(response => {
    if (response.status === 401) {
      loginError.textContent = "La clave pública de Supabase no es válida o pertenece a otro proyecto. Revisá supabase-config.js.";
    }
  }).catch(() => {
    loginError.textContent = "No se pudo contactar con Supabase. Revisá tu conexión e intentá nuevamente.";
  });
} else {
  loginError.textContent = window.supabase
    ? "Configurá la URL y la clave pública de Supabase en supabase-config.js."
    : "No se pudo cargar la librería de Supabase.";
}

function showPatitasApp(email) {
  loginScreen.classList.add("login-hidden");
  appShell.classList.remove("login-hidden");
  document.getElementById("signedInEmail").textContent = email || "";
}

function showPatitasLogin() {
  appShell.classList.add("login-hidden");
  loginScreen.classList.remove("login-hidden");
}

function friendlyError(error) {
  const message = error && error.message ? error.message : "Error inesperado.";
  if (message === "Invalid API key") {
    return "La clave pública de Supabase no es válida o pertenece a otro proyecto. Revisá supabase-config.js.";
  }
  if (message.includes("Invalid login credentials")) {
    return "Correo electrónico o contraseña incorrectos.";
  }
  if (message.includes("Email not confirmed")) {
    return "Confirmá el correo electrónico antes de iniciar sesión.";
  }
  if (message.includes("Failed to fetch") || message.includes("NetworkError")) {
    return "No se pudo contactar con Supabase. Revisá tu conexión e intentá nuevamente.";
  }
  if (message.includes("clientes_dni_key")) return "Ya existe un cliente con ese DNI.";
  if (message.includes("productos_codigo_key")) return "Ya existe un producto con ese código.";
  if (message.includes("mascotas_cliente_id_fkey") || message.includes("ventas_cliente_id_fkey")) {
    return "No se puede eliminar el cliente porque tiene mascotas o ventas asociadas.";
  }
  if (message.includes("ventas_producto_id_fkey")) {
    return "No se puede eliminar el producto porque aparece en ventas registradas.";
  }
  return message;
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 4000);
}

function reportError(action, error) {
  console.error(action, error);
  showToast(`${action}: ${friendlyError(error)}`);
}

function money(value) {
  return "$ " + Number(value || 0).toLocaleString("es-AR");
}

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

async function loadData() {
  const results = await Promise.all([
    supabaseClient.from("clientes").select("*").order("nombre"),
    supabaseClient.from("mascotas").select("*").order("nombre"),
    supabaseClient.from("productos").select("*").order("nombre"),
    supabaseClient.from("ventas").select("*").order("fecha", { ascending: false })
  ]);

  const failedResult = results.find(result => result.error);
  if (failedResult) throw failedResult.error;

  const [clientesResult, mascotasResult, productosResult, ventasResult] = results;
  const clientes = clientesResult.data;
  const productos = productosResult.data;

  const clientsById = new Map(clientes.map(client => [client.id, client]));
  const productsById = new Map(productos.map(product => [product.id, product]));

  data = {
    clientes,
    mascotas: mascotasResult.data.map(pet => ({
      ...pet,
      dueno: clientsById.get(pet.cliente_id)?.nombre || ""
    })),
    productos,
    ventas: ventasResult.data.map(sale => ({
      ...sale,
      cliente: clientsById.get(sale.cliente_id)?.nombre || "",
      producto: productsById.get(sale.producto_id)?.nombre || ""
    }))
  };

  renderAll();
}

async function activateSession(session) {
  if (!session || !session.user) return;

  const userId = session.user.id;
  if (currentUserId === userId || activatingUserId === userId) return;

  activatingUserId = userId;

  try {
    await loadData();
    currentUserId = userId;
    showPatitasApp(session.user.email);
    loginError.textContent = "";
  } catch (error) {
    console.error("No se pudieron cargar los datos de Supabase.", error);
    loginError.textContent = `No se pudieron cargar los datos: ${friendlyError(error)}`;
    showPatitasLogin();
  } finally {
    activatingUserId = null;
  }
}

function clearSessionView() {
  currentUserId = null;
  activatingUserId = null;
  data = emptyData();
  renderAll();
  showPatitasLogin();
}

if (supabaseClient) {
  supabaseClient.auth.onAuthStateChange((event, session) => {
    window.setTimeout(() => {
      if (session && (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) {
        activateSession(session);
      } else if (event === "SIGNED_OUT") {
        clearSessionView();
      }
    }, 0);
  });

  supabaseClient.auth.getSession().then(({ data: sessionData, error }) => {
    if (error) throw error;

    if (sessionData.session) {
      activateSession(sessionData.session);
    } else {
      showPatitasLogin();
    }
  }).catch(error => {
    console.error("No se pudo restaurar la sesión.", error);
    loginError.textContent = `No se pudo comprobar la sesión: ${friendlyError(error)}`;
    showPatitasLogin();
  });
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!supabaseClient) {
    loginError.textContent = "Configurá Supabase antes de iniciar sesión.";
    return;
  }

  const email = document.getElementById("loginEmail").value.trim().toLowerCase();
  const password = document.getElementById("loginPassword").value;
  rememberSession = document.getElementById("rememberLogin").checked;

  try {
    const { data: sessionData, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await activateSession(sessionData.session);
  } catch (error) {
    console.error("No se pudo iniciar sesión.", error);
    loginError.textContent = `No se pudo iniciar sesión: ${friendlyError(error)}`;
  }
});

document.getElementById("togglePassword").addEventListener("click", () => {
  const field = document.getElementById("loginPassword");
  field.type = field.type === "password" ? "text" : "password";
});

document.getElementById("logoutButton").addEventListener("click", async () => {
  if (!supabaseClient) return;

  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    loginForm.reset();
    clearSessionView();
  } catch (error) {
    reportError("No se pudo cerrar la sesión", error);
  }
});

function go(page) {
  const target = document.getElementById("page-" + page);
  if (!target) return;

  document.querySelectorAll(".page").forEach(section => section.classList.remove("active"));
  target.classList.add("active");

  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  document.getElementById("currentSection").textContent = page[0].toUpperCase() + page.slice(1);
  document.getElementById("sidebar").classList.remove("open");
}

document.querySelectorAll(".nav-link[data-page]").forEach(button => {
  button.addEventListener("click", () => go(button.dataset.page));
});

document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => go(button.dataset.go));
});

document.getElementById("menuToggle").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("open");
});

document.getElementById("todayDate").textContent = new Date().toLocaleDateString("es-AR", {
  day: "2-digit",
  month: "long",
  year: "numeric"
});

const configs = {
  clientes: {
    title: "cliente",
    fields: [
      ["nombre", "Nombre y apellido", "text", true],
      ["dni", "DNI", "text", true],
      ["telefono", "Teléfono", "tel", true],
      ["email", "Email", "email", false],
      ["direccion", "Dirección", "text", false]
    ]
  },

  mascotas: {
    title: "mascota",
    fields: [
      ["nombre", "Nombre de la mascota", "text", true],
      ["especie", "Especie", "select", true, ["Perro", "Gato", "Ave", "Conejo", "Otro"]],
      ["raza", "Raza", "text", false],
      ["sexo", "Sexo", "select", true, ["Hembra", "Macho"]],
      ["edad", "Edad", "text", false],
      ["cliente_id", "Dueño", "select", true, "clientes"]
    ]
  },

  productos: {
    title: "producto",
    fields: [
      ["nombre", "Nombre del producto", "text", true],
      ["categoria", "Categoría", "select", true, ["Alimentos", "Medicamentos", "Higiene", "Accesorios", "Otros"]],
      ["marca", "Marca", "text", false],
      ["precio", "Precio", "number", true],
      ["stock", "Stock actual", "number", true],
      ["minimo", "Stock mínimo", "number", true],
      ["vencimiento", "Fecha de vencimiento", "date", false]
    ]
  },

  stock: {
    title: "actualización de stock",
    fields: [
      ["productoId", "Producto", "select", true, "productos"],
      ["cantidad", "Cantidad a agregar", "number", true]
    ]
  },

  ventas: {
    title: "venta",
    fields: [
      ["cliente_id", "Cliente", "select", true, "clientes"],
      ["productoId", "Producto", "select", true, "productos"],
      ["cantidad", "Cantidad", "number", true]
    ]
  }
};

function appendSelectOptions(select, options, selectedValue) {
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Seleccionar...";
  select.appendChild(placeholder);

  options.forEach(option => {
    const item = document.createElement("option");
    item.value = option.value;
    item.textContent = option.label;
    select.appendChild(item);
  });

  if (selectedValue !== undefined && selectedValue !== null) {
    select.value = String(selectedValue);
  }
}

function openModal(type, id = null) {
  if (!data[type] || !configs[type]) return;

  currentType = type;
  editing = id;

  const config = configs[type];
  const record = id ? data[type].find(item => item.id === id) : {};

  document.getElementById("modalTitle").textContent = (id ? "Editar " : "Nuevo ") + config.title;

  const fields = document.getElementById("formFields");
  fields.replaceChildren();

  config.fields.forEach(([key, label, kind, required, options]) => {
    const wrapper = document.createElement("div");
    wrapper.className = "field";

    const fieldLabel = document.createElement("label");
    fieldLabel.textContent = label + (required ? " *" : "");
    fieldLabel.htmlFor = "f_" + key;
    wrapper.appendChild(fieldLabel);

    let input;

    if (kind === "select") {
      input = document.createElement("select");
      input.name = key;

      if (Array.isArray(options)) {
        appendSelectOptions(
          input,
          options.map(value => ({ value, label: value })),
          record[key]
        );
      } else {
        const values = options === "clientes"
          ? data.clientes.map(client => ({ value: client.id, label: client.nombre }))
          : data.productos.map(product => ({ value: product.id, label: product.nombre }));

        const selected = key === "cliente_id" && type === "mascotas"
          ? record.cliente_id
          : record[key];

        appendSelectOptions(input, values, selected);
      }
    } else {
      input = document.createElement("input");
      input.name = key;
      input.type = kind;

      if (kind === "number") {
        input.min = type === "stock" || type === "ventas" ? "1" : "0";
        input.step = key === "precio" ? "0.01" : "1";
      }

      if (record[key] !== undefined && record[key] !== null) {
        input.value = record[key];
      }
    }

    input.id = "f_" + key;
    input.required = required;

    if ((type === "stock" || type === "ventas") && key === "productoId") {
      input.value = "";
    }

    if (type === "ventas" && key === "cliente_id") {
      input.value = "";
    }

    if (type === "stock" || type === "ventas") {
      wrapper.classList.add("full");
    }

    wrapper.appendChild(input);
    fields.appendChild(wrapper);
  });

  document.getElementById("modalBackdrop").classList.add("show");
}

function closeModal() {
  document.getElementById("modalBackdrop").classList.remove("show");
}

document.querySelectorAll("[data-add]").forEach(button => {
  button.addEventListener("click", () => openModal(button.dataset.add));
});

document.getElementById("closeModal").addEventListener("click", closeModal);
document.getElementById("cancelModal").addEventListener("click", closeModal);

document.getElementById("modalBackdrop").addEventListener("click", event => {
  if (event.target.id === "modalBackdrop") closeModal();
});

function getFormObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function saveRecord(form) {
  if (!supabaseClient || !currentUserId) {
    showToast("Iniciá sesión para guardar cambios.");
    return;
  }

  const values = getFormObject(form);
  let successMessage = "Registro guardado correctamente.";
  let alertProductId = null;

  if (currentType === "stock") {
    const quantity = Number(values.cantidad);

    if (!values.productoId || !Number.isInteger(quantity) || quantity <= 0) {
      showToast("Seleccioná un producto e ingresá una cantidad válida.");
      return;
    }

    const { error } = await supabaseClient.rpc("agregar_stock", {
      p_producto_id: values.productoId,
      p_cantidad: quantity
    });

    if (error) throw error;

    alertProductId = values.productoId;
    successMessage = "¡Stock actualizado correctamente!";

  } else if (currentType === "ventas") {
    const quantity = Number(values.cantidad);

    if (!values.cliente_id || !values.productoId || !Number.isInteger(quantity) || quantity <= 0) {
      showToast("Seleccioná un cliente, un producto y una cantidad válida.");
      return;
    }

    const { error } = await supabaseClient.rpc("registrar_venta", {
      p_cliente_id: values.cliente_id,
      p_producto_id: values.productoId,
      p_cantidad: quantity
    });

    if (error) throw error;

    alertProductId = values.productoId;
    successMessage = "Venta registrada correctamente.";

  } else {
    const table = currentType;
    const payload = { ...values };

    if (currentType === "productos") {
      payload.precio = Number(values.precio);
      payload.stock = Number(values.stock);
      payload.minimo = Number(values.minimo);
      payload.marca = values.marca || null;
      payload.vencimiento = values.vencimiento || null;

      if (!editing) {
        payload.codigo = "P" + Date.now().toString(36).toUpperCase();
      }

      alertProductId = editing || null;

    } else if (currentType === "clientes") {
      payload.email = values.email || null;
      payload.direccion = values.direccion || null;

    } else if (currentType === "mascotas") {
      payload.raza = values.raza || null;
      payload.edad = values.edad || null;
    }

    const request = editing
      ? supabaseClient.from(table).update(payload).eq("id", editing)
      : supabaseClient.from(table).insert(payload);

    const { data: savedRecord, error } = await request.select("id").single();

    if (error) throw error;

    if (currentType === "productos") {
      alertProductId = savedRecord.id;
    }

    successMessage = editing ? "Registro actualizado." : "Registro guardado correctamente.";
  }

  closeModal();
  form.reset();

  try {
    await loadData();
  } catch (error) {
    console.error("El cambio se guardó, pero no se pudo actualizar la vista.", error);
    showToast(`Se guardó el cambio, pero no se pudo recargar la información: ${friendlyError(error)}`);
    return;
  }

  showToast(successMessage);

  if (alertProductId) {
    notifyProductAlerts(alertProductId);
  }
}

document.getElementById("recordForm").addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await saveRecord(event.currentTarget);
  } catch (error) {
    reportError("No se pudo guardar el registro", error);
  }
});

function actionButtons(type, id) {
  return `<button class="action-btn" data-action="edit" data-type="${esc(type)}" data-id="${esc(id)}" title="Editar">✎</button><button class="action-btn delete" data-action="delete" data-type="${esc(type)}" data-id="${esc(id)}" title="Eliminar">⌫</button>`;
}

document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const { action, type, id } = button.dataset;

  if (action === "edit") openModal(type, id);
  if (action === "delete") deleteRecord(type, id);
});

async function deleteRecord(type, id) {
  if (!confirm("¿Seguro que querés eliminar este registro?")) return;

  try {
    const { data: deletedRows, error } = await supabaseClient
      .from(type)
      .delete()
      .eq("id", id)
      .select("id");

    if (error) throw error;

    if (!deletedRows || deletedRows.length === 0) {
      throw new Error("No se encontró el registro o no tenés permiso para eliminarlo.");
    }

  } catch (error) {
    reportError("No se pudo eliminar el registro", error);
    return;
  }

  try {
    await loadData();
  } catch (error) {
    console.error("El registro se eliminó, pero no se pudo actualizar la vista.", error);
    showToast(`Se eliminó el registro, pero no se pudo recargar la información: ${friendlyError(error)}`);
    return;
  }

  showToast("Registro eliminado.");
}

function badgeStock(product) {
  if (product.stock <= 0) return '<span class="badge out">Agotado</span>';
  if (product.stock <= product.minimo) return '<span class="badge low">Stock bajo</span>';
  return '<span class="badge good">Normal</span>';
}

function emptyRow(columns) {
  return `<tr><td colspan="${columns}" class="empty">No hay registros para mostrar.</td></tr>`;
}

const EXPIRY_ALERT_DAYS = 30;

function getExpiryAlert(product) {
  if (!product.vencimiento) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const expiry = new Date(product.vencimiento + "T00:00:00");
  const days = Math.ceil((expiry - today) / 86400000);

  if (days < 0) {
    return `Vencido: ${product.nombre} (${formatDate(product.vencimiento)})`;
  }

  if (days <= EXPIRY_ALERT_DAYS) {
    return `Próximo a vencer: ${product.nombre} (${days === 0 ? "vence hoy" : "vence en " + days + " día(s)"})`;
  }

  return null;
}

function formatDate(value) {
  return value ? new Date(value + "T00:00:00").toLocaleDateString("es-AR") : "—";
}

function getProductAlerts(product) {
  const alerts = [];

  if (product.stock <= product.minimo) {
    alerts.push(`Stock bajo: ${product.nombre} (${product.stock} disponible(s), mínimo ${product.minimo})`);
  }

  const expiryAlert = getExpiryAlert(product);

  if (expiryAlert) alerts.push(expiryAlert);

  return alerts;
}

function notifyProductAlerts(id) {
  const product = data.productos.find(item => item.id === id);
  if (!product) return;

  const alerts = getProductAlerts(product);

  if (alerts.length) {
    showToast(alerts.join(" · "));
  }
}

function getInventoryAlerts() {
  return data.productos.flatMap(getProductAlerts);
}

function renderClientes() {
  const query = (document.getElementById("searchClientes").value || "").toLowerCase();

  const rows = data.clientes.filter(client =>
    (client.nombre + client.dni).toLowerCase().includes(query)
  );

  document.getElementById("clientesTable").innerHTML = rows.map(client =>
    `<tr><td><b>${esc(client.nombre)}</b></td><td>${esc(client.dni)}</td><td>${esc(client.telefono)}</td><td>${esc(client.email)}</td><td>${esc(client.direccion)}</td><td>${actionButtons("clientes", client.id)}</td></tr>`
  ).join("") || emptyRow(6);

  document.getElementById("clientesFoot").textContent =
    `Mostrando ${rows.length} de ${data.clientes.length} clientes`;
}

function renderMascotas() {
  const query = (document.getElementById("searchMascotas").value || "").toLowerCase();

  const rows = data.mascotas.filter(pet =>
    (pet.nombre + pet.especie + pet.dueno).toLowerCase().includes(query)
  );

  document.getElementById("mascotasTable").innerHTML = rows.map(pet =>
    `<tr><td><b>🐾 ${esc(pet.nombre)}</b></td><td>${esc(pet.especie)}</td><td>${esc(pet.raza)}</td><td>${esc(pet.sexo)}</td><td>${esc(pet.edad)}</td><td>${esc(pet.dueno)}</td><td>${actionButtons("mascotas", pet.id)}</td></tr>`
  ).join("") || emptyRow(7);

  document.getElementById("mascotasFoot").textContent =
    `Mostrando ${rows.length} de ${data.mascotas.length} mascotas`;
}

function renderProductos() {
  const query = (document.getElementById("searchProductos").value || "").toLowerCase();

  const rows = data.productos.filter(product =>
    (product.nombre + product.categoria + product.codigo).toLowerCase().includes(query)
  );

  document.getElementById("productosTable").innerHTML = rows.map(product =>
    `<tr><td>${esc(product.codigo)}</td><td><b>${esc(product.nombre)}</b></td><td>${esc(product.categoria)}</td><td>${esc(product.marca)}</td><td>${money(product.precio)}</td><td>${product.stock}</td><td>${formatDate(product.vencimiento)}</td><td>${badgeStock(product)}</td><td>${actionButtons("productos", product.id)}</td></tr>`
  ).join("") || emptyRow(9);

  document.getElementById("productosFoot").textContent =
    `Mostrando ${rows.length} de ${data.productos.length} productos`;
}

function renderStock() {
  document.getElementById("stockTable").innerHTML = data.productos.map(product =>
    `<tr><td><b>${esc(product.nombre)}</b></td><td>${esc(product.categoria)}</td><td>${product.stock}</td><td>${product.minimo}</td><td>${formatDate(product.vencimiento)}</td><td>${badgeStock(product)}</td></tr>`
  ).join("") || emptyRow(6);

  document.getElementById("stockTotal").textContent = data.productos.length;

  document.getElementById("stockLow").textContent =
    data.productos.filter(product => product.stock <= product.minimo).length;

  document.getElementById("stockUnits").textContent =
    data.productos.reduce((sum, product) => sum + product.stock, 0);
}

function renderVentas() {
  document.getElementById("ventasTable").innerHTML = data.ventas.map(sale =>
    `<tr><td>${formatDate(sale.fecha.slice(0, 10))}</td><td>${esc(sale.cliente)}</td><td>${esc(sale.producto)}</td><td>${sale.cantidad}</td><td><b>${money(sale.total)}</b></td></tr>`
  ).join("") || emptyRow(5);
}

function renderDashboard() {
  const lowStock = data.productos.filter(product => product.stock <= product.minimo);
  const alerts = getInventoryAlerts();

  document.getElementById("countClientes").textContent = data.clientes.length;
  document.getElementById("countMascotas").textContent = data.mascotas.length;
  document.getElementById("countProductos").textContent = data.productos.length;
  document.getElementById("countStockBajo").textContent = lowStock.length;
  document.getElementById("countAlertas").textContent = alerts.length;

  document.getElementById("alertDot").style.display = alerts.length ? "block" : "none";

  document.getElementById("lowStockTable").innerHTML = lowStock.slice(0, 5).map(product =>
    `<tr><td>${esc(product.nombre)}</td><td>${esc(product.categoria)}</td><td>${product.stock}</td><td>${badgeStock(product)}</td></tr>`
  ).join("") || emptyRow(4);

  document.getElementById("latestSalesTable").innerHTML = data.ventas.slice(0, 5).map(sale =>
    `<tr><td>${formatDate(sale.fecha.slice(0, 10))}</td><td>${esc(sale.cliente)}</td><td><b>${money(sale.total)}</b></td></tr>`
  ).join("") || emptyRow(3);
}

function renderReports() {
  const total = data.ventas.reduce((sum, sale) => sum + Number(sale.total), 0);

  document.getElementById("reportClientes").textContent = data.clientes.length;
  document.getElementById("reportMascotas").textContent = data.mascotas.length;
  document.getElementById("reportProductos").textContent = data.productos.length;
  document.getElementById("reportVentas").textContent = money(total);

  document.getElementById("reportStockText").textContent =
    `Hay ${data.productos.reduce((sum, product) => sum + product.stock, 0)} unidades disponibles. ` +
    `${data.productos.filter(product => product.stock <= product.minimo).length} productos necesitan reposición.`;
}

function renderAll() {
  renderClientes();
  renderMascotas();
  renderProductos();
  renderStock();
  renderVentas();
  renderDashboard();
  renderReports();
}

[
  ["searchClientes", renderClientes],
  ["searchMascotas", renderMascotas],
  ["searchProductos", renderProductos]
].forEach(([id, render]) => {
  document.getElementById(id).addEventListener("input", render);
});

document.getElementById("alertButton").addEventListener("click", () => {
  const alerts = getInventoryAlerts();

  window.alert(alerts.length
    ? `Alertas de inventario:\n\n${alerts.map(message => "• " + message).join("\n")}`
    : "No hay alertas de inventario.");
});

document.getElementById("exportButton").addEventListener("click", () => {
  const summary = [
    ["REPORTE PATITAS"],
    ["Clientes", data.clientes.length],
    ["Mascotas", data.mascotas.length],
    ["Productos", data.productos.length],
    ["Total vendido", data.ventas.reduce((sum, sale) => sum + Number(sale.total), 0)],
    ["Productos con stock bajo", data.productos.filter(product => product.stock <= product.minimo).length]
  ];

  const csv = summary.map(row => row.join(";")).join("\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "reporte_patitas.csv";
  link.click();

  URL.revokeObjectURL(url);
});

// --- ESCÁNER DE FACTURAS (QR ARCA / FOTO / CÁMARA) ---
(() => {
  const btnScanCamera = document.getElementById("btnScanCamera");
  const inputScanFile = document.getElementById("inputScanFile");
  const btnCargarVentaFactura = document.getElementById("btnCargarVentaFactura");
  const qrReaderEl = document.getElementById("qrReader");
  const scanStatusEl = document.getElementById("scanStatus");
  const scanRawBox = document.getElementById("scanRawBox");

  if (!btnScanCamera || !inputScanFile || !qrReaderEl) return;

  let scannerInstance = null;
  let ultimoImporteEscaneado = 120700;

  function parsearMontoTexto(texto) {
    if (!texto) return 0;
    const limpio = String(texto)
      .replace(/\$/g, "")
      .replace(/\s+/g, "")
      .replace(/\./g, "")
      .replace(",", ".");
    const numero = Number(limpio);
    return Number.isFinite(numero) && numero > 0 ? numero : 0;
  }

  function ensureScanner() {
    if (typeof Html5Qrcode === "undefined") {
      if (scanStatusEl) {
        scanStatusEl.textContent = "No se pudo cargar la librería de escaneo. Revisá la conexión.";
      }
      return null;
    }
    if (!scannerInstance) {
      scannerInstance = new Html5Qrcode("qrReader");
    }
    return scannerInstance;
  }

  function renderFacturaFromQR(rawText) {
    if (scanStatusEl) {
      scanStatusEl.textContent = "Factura escaneada correctamente.";
    }
    showToast("Factura escaneada con éxito.");

    scanRawBox.style.display = "block";

    try {
      const parsedUrl = new URL(rawText);
      const base64Data = parsedUrl.searchParams.get("p");

      if (base64Data) {
        const parsed = JSON.parse(atob(base64Data));
        const ptoVta = String(parsed.ptoVta ?? "").padStart(4, "0");
        const nroCmp = String(parsed.nroCmp ?? "").padStart(8, "0");

        if (parsed.fecha) {
          document.getElementById("facFecha").textContent = parsed.fecha;
        }
        if (parsed.ptoVta !== undefined || parsed.nroCmp !== undefined) {
          document.getElementById("facNumero").textContent = `N° ${ptoVta}-${nroCmp}`;
        }
        if (parsed.importe !== undefined) {
          const importeNum = Number(parsed.importe);
          if (Number.isFinite(importeNum) && importeNum > 0) {
            ultimoImporteEscaneado = importeNum;
          }
          document.getElementById("facTotal").textContent = money(parsed.importe);
        }
        // El lector solo muestra el contenido del QR; no certifica la validez fiscal.
        const caeField = document.getElementById("facCae");
        if (parsed.codAut && caeField) {
          caeField.textContent = "Código de autorización leído (sin validar)";
        }
        const statusBadge = document.getElementById("facEstado");
        if (statusBadge) statusBadge.textContent = "QR LEÍDO · NO VALIDADO POR ARCA";

        scanRawBox.innerHTML =
          `<strong>Datos ARCA detectados:</strong> CUIT ${esc(parsed.cuit || "-")} · Tipo ${esc(parsed.tipoCmp || "-")} · Moneda ${esc(parsed.moneda || "-")}`;
        return;
      }
    } catch (_) {
      // Si el QR no es una URL de ARCA/AFIP, se muestra el texto leído directamente
    }

    const safeText = typeof esc === "function" ? esc(rawText) : rawText;
    scanRawBox.innerHTML = `<strong>Contenido escaneado:</strong> ${safeText}`;
  }

  if (btnCargarVentaFactura) {
    btnCargarVentaFactura.addEventListener("click", () => {
      if (!data.clientes.length || !data.productos.length) {
        showToast("Necesitás tener al menos un cliente y un producto cargados.");
        return;
      }

      const totalActual =
        ultimoImporteEscaneado ||
        parsearMontoTexto(document.getElementById("facTotal")?.textContent);

      let mejorProducto = data.productos[0];
      let mejorCantidad = 1;
      let menorDiferencia = Infinity;

      for (const prod of data.productos) {
        const precio = Number(prod.precio || 0);
        if (precio <= 0) continue;

        const cantEstimada = Math.max(1, Math.round(totalActual / precio));
        const diff = Math.abs(precio * cantEstimada - totalActual);

        if (diff < menorDiferencia) {
          menorDiferencia = diff;
          mejorProducto = prod;
          mejorCantidad = cantEstimada;
        }
      }

      openModal("ventas");

      const selectProd = document.getElementById("f_productoId");
      const inputCant = document.getElementById("f_cantidad");

      if (selectProd && mejorProducto) {
        selectProd.value = String(mejorProducto.id);
      }
      if (inputCant) {
        inputCant.value = String(mejorCantidad);
      }

      showToast(`Importe de referencia: ${money(totalActual)}. Elegí el cliente y guardá.`);
    });
  }

  btnScanCamera.addEventListener("click", async () => {
    const scanner = ensureScanner();
    if (!scanner) return;

    qrReaderEl.style.display = "block";
    if (scanStatusEl) scanStatusEl.textContent = "Activando cámara...";

    try {
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          renderFacturaFromQR(decodedText);
          try {
            await scanner.stop();
            qrReaderEl.style.display = "none";
          } catch (_) {}
        },
        () => {}
      );
      if (scanStatusEl) scanStatusEl.textContent = "Apuntá la cámara al QR de la factura.";
    } catch (_) {
      if (scanStatusEl) {
        scanStatusEl.textContent = "No se pudo abrir la cámara. Probá con 'Subir foto'.";
      }
    }
  });

  inputScanFile.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const scanner = ensureScanner();
    if (!scanner) return;

    if (scanStatusEl) scanStatusEl.textContent = "Analizando imagen...";
    try {
      const decodedText = await scanner.scanFile(file, true);
      renderFacturaFromQR(decodedText);
    } catch (_) {
      if (scanStatusEl) {
        scanStatusEl.textContent = "No se detectó un código QR legible en esa imagen.";
      }
    } finally {
      event.target.value = "";
    }
  });
})();

renderAll();