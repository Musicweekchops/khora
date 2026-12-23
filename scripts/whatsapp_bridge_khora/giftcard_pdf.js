// Generador de PDF A4 imprimible para Gift Cards de Khora
// Usa el navegador Chromium ya activo en whatsapp-web.js (client.pupBrowser) sin dependencias extra.

function escapeHtml(raw) {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export function buildGiftCardPrintHtml(gc) {
  const teacherName = gc.teacher_name || "Arnaldo Allende"
  const modalidadLabel = gc.modalidad === "online" ? "Online en vivo" : "Presencial · Ñuñoa"
  const subtitle =
    gc.plan_type === "TRIAL"
      ? "1 sesión personalizada (60 min) · Presencial en Ñuñoa u Online"
      : gc.plan_type === "MONTHLY"
        ? "1 mes de membresía (1 clase semanal + tareas y videos de apoyo)"
        : "Pack Trimestral (3 meses completos + seguimiento semanal)"
  const redeemUrl = `https://khora.cl/regalar/canjear?code=${encodeURIComponent(gc.code)}`

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #f5f3ef;
      color: #1c1917;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 640px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e7e1d6;
      border-radius: 24px;
      padding: 40px 36px 36px;
      text-align: center;
    }
    .eyebrow {
      font-size: 11px;
      letter-spacing: 0.28em;
      text-transform: uppercase;
      color: #78716c;
      font-weight: 700;
    }
    h1 {
      margin: 10px 0 26px;
      font-size: 26px;
      line-height: 1.2;
      color: #1c1917;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .card {
      border-radius: 22px;
      background: linear-gradient(125deg, #120929 0%, #24124d 52%, #130b24 100%);
      padding: 30px 30px 26px;
      text-align: left;
      color: #ffffff;
      border: 1px solid rgba(167, 139, 250, 0.35);
    }
    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 42px;
    }
    .brand {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.3em;
      text-transform: uppercase;
      color: #ffffff;
    }
    .pill {
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.25em;
      text-transform: uppercase;
      color: #ddd6fe;
      border: 1px solid rgba(167, 139, 250, 0.5);
      background: rgba(124, 58, 237, 0.25);
      padding: 5px 12px;
      border-radius: 999px;
    }
    .accent-bar {
      width: 42px;
      height: 3px;
      border-radius: 3px;
      background: linear-gradient(90deg, #a78bfa, #d9bc8c);
      margin-bottom: 12px;
    }
    .for-label {
      font-size: 14px;
      font-weight: 800;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: rgba(255, 255, 255, 0.85);
    }
    .recipient {
      font-size: 40px;
      line-height: 1.02;
      font-weight: 900;
      letter-spacing: -0.03em;
      margin-top: 6px;
      color: #ffffff;
    }
    .plan {
      margin-top: 14px;
      font-size: 14px;
      color: rgba(255, 255, 255, 0.86);
    }
    .card-bottom {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-top: 38px;
      padding-top: 16px;
      border-top: 1px solid rgba(255, 255, 255, 0.14);
    }
    .from {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.78);
    }
    .from em {
      font-family: Georgia, serif;
      font-size: 18px;
      color: #ffffff;
      font-style: italic;
    }
    .code {
      font-family: Menlo, Consolas, monospace;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.22em;
      color: #e6cb9a;
    }
    .dedication {
      margin-top: 22px;
      background: #fffdf9;
      border: 1px solid #e7e1d6;
      border-radius: 16px;
      padding: 22px 24px;
      text-align: left;
    }
    .dedication p {
      margin: 0;
      font-family: Georgia, "Times New Roman", serif;
      font-style: italic;
      font-size: 18px;
      line-height: 1.45;
      color: #292524;
    }
    .dedication .sig {
      margin-top: 10px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-style: normal;
      font-size: 12px;
      color: #78716c;
      font-weight: 600;
    }
    .details {
      margin-top: 24px;
      font-size: 14px;
      color: #57534e;
      line-height: 1.55;
    }
    .redeem-box {
      margin-top: 20px;
      padding: 16px 20px;
      border-radius: 14px;
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
      font-size: 13px;
      color: #4c1d95;
      line-height: 1.5;
    }
    .redeem-box strong { color: #2e1065; }
    .footer {
      margin-top: 18px;
      font-size: 11px;
      color: #a8a29e;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="eyebrow">Tienes un regalo</div>
    <h1>${escapeHtml(gc.buyer_name)} te regaló clases de batería</h1>

    <div class="card">
      <div class="card-top">
        <div class="brand">${escapeHtml(teacherName.toUpperCase())}</div>
        <div class="pill">Gift Card</div>
      </div>
      <div class="accent-bar"></div>
      <div class="for-label">Un regalo para</div>
      <div class="recipient">${escapeHtml(gc.recipient_name)}</div>
      <div class="plan"><strong>${escapeHtml(gc.plan_title)}</strong> &nbsp;·&nbsp; ${escapeHtml(modalidadLabel)}</div>
      <div class="card-bottom">
        <div class="from">De <em>${escapeHtml(gc.buyer_name)}</em></div>
        <div class="code">${escapeHtml(gc.code)}</div>
      </div>
    </div>

    ${
      gc.dedication
        ? `<div class="dedication">
            <p>“${escapeHtml(gc.dedication)}”</p>
            <div class="sig">— ${escapeHtml(gc.buyer_name)}</div>
          </div>`
        : ""
    }

    <div class="details">
      ${escapeHtml(subtitle)}<br/>
      con <strong>${escapeHtml(teacherName)}</strong>. Ya está pagado, no necesitas pagar nada.
    </div>

    <div class="redeem-box">
      <strong>Cómo canjear tu regalo:</strong><br/>
      Entra a <strong>${escapeHtml(redeemUrl)}</strong> e ingresa el código <strong>${escapeHtml(gc.code)}</strong> para elegir el día y horario que más te acomode.
    </div>

    <div class="footer">
      Código: ${escapeHtml(gc.code)} · Válido por 90 días · Ñuñoa, a 2 cuadras de Metro Ñuñoa (L6) · khora.cl
    </div>
  </div>
</body>
</html>`
}

export async function generarGiftCardPdfBase64(pupBrowser, gc) {
  if (!pupBrowser) throw new Error("pupBrowser no disponible")
  const page = await pupBrowser.newPage()
  try {
    await page.setContent(buildGiftCardPrintHtml(gc), { waitUntil: "domcontentloaded" })
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
    })
    return Buffer.from(pdfBuffer).toString("base64")
  } finally {
    await page.close().catch(() => {})
  }
}
