const form = document.getElementById("applicationForm");
const message = document.getElementById("formMessage");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.className = "message";
  message.textContent = "جاري إرسال طلبك...";
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const response = await fetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "تعذر إرسال الطلب.");
    message.textContent = `تم إرسال طلبك بنجاح! رقم الطلب: ${result.id} ⚡`;
    form.reset();
  } catch (error) {
    message.className = "message error";
    message.textContent = error.message || "تعذر الاتصال بالسيرفر.";
  }
});