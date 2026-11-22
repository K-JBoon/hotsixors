const plate = document.querySelector("[data-plate]");
const dialog = document.querySelector("[data-plate-dialog]");

if (plate && dialog) {
  const open = async () => {
    const copy = plate.cloneNode(true);
    copy.removeAttribute("data-plate");
    copy.querySelector("[data-plate-open]")?.remove();
    const img = copy.querySelector("img");
    img?.removeAttribute("loading");
    await img?.decode().catch(() => {});
    dialog.querySelector(".bg-plate")?.remove();
    dialog.append(copy);
    dialog.showModal();
  };

  plate.addEventListener("click", (e) => {
    if (!e.target.closest("a")) open();
  });

  dialog.addEventListener("click", (e) => {
    if (e.target === dialog || e.target.closest("a, .bg-plate, [data-plate-close]")) dialog.close();
  });
}
