import { valueAt } from "./js/scaling.js";

const scope = document.querySelector("[data-time-scope]");
const slider = scope?.querySelector("[data-time-slider]");

if (slider) {
  const display = scope.querySelector("[data-time-display]");
  const entries = Array.from(scope.querySelectorAll("[data-base][data-brackets]"), (el) => ({
    el,
    base: parseFloat(el.dataset.base),
    brackets: JSON.parse(el.dataset.brackets),
  })).filter((e) => Number.isFinite(e.base));

  const format = (value) => String(Number(value.toFixed(2)));

  const apply = (minute) => {
    if (display) display.textContent = String(minute);
    for (const { el, base, brackets } of entries) el.textContent = format(valueAt(base, brackets, minute));
  };

  slider.addEventListener("input", () => apply(parseInt(slider.value, 10)));
  apply(parseInt(slider.value, 10));
}
