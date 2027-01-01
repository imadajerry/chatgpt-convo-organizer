/** Small non-blocking notice, used as the manual fallback when automation fails. */
export function showToast(message: string, durationMs = 12000): void {
  document.getElementById("cpo-toast")?.remove();
  const toast = document.createElement("div");
  toast.id = "cpo-toast";
  toast.setAttribute("role", "status");
  toast.textContent = message;
  toast.style.whiteSpace = "pre-line";
  Object.assign(toast.style, {
    position: "fixed", bottom: "20px", left: "50%", transform: "translateX(-50%)",
    maxWidth: "480px", padding: "10px 14px", borderRadius: "10px", zIndex: "2147483647",
    background: "#202123", color: "#fff", font: "13px/1.4 system-ui, sans-serif",
    boxShadow: "0 4px 16px rgba(0,0,0,.35)", cursor: "pointer"
  });
  toast.addEventListener("click", () => toast.remove());
  document.body.appendChild(toast);
  window.setTimeout(() => toast.remove(), durationMs);
}
