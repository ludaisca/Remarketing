// Corre antes de pintar: quien eligió modo oscuro no ve un destello blanco.
try {
  var t = JSON.parse(localStorage.getItem("apariencia") || "{}").tema;
  if (t === "oscuro" || (t !== "claro" && matchMedia("(prefers-color-scheme: dark)").matches)) document.documentElement.classList.add("dark");
  document.documentElement.dataset.tema = t || "sistema";
} catch (e) {}
