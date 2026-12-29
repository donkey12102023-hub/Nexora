const DESTINATION_EMAIL = "Nexoraassessoriass@gmail.com";
const MAX_FILE_BYTES = 15 * 1024 * 1024;

function doGet() {
  return jsonResponse({
    success: true,
    service: "Nexora Apps Script",
    message: "Web App ativo. O envio de extratos utiliza POST."
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ success: false, error: "Requisição vazia." });
    }

    const data = JSON.parse(e.postData.contents);
    const expectedToken = PropertiesService.getScriptProperties().getProperty("NEXORA_TOKEN");

    if (!expectedToken || !data.token || !constantTimeEquals(String(data.token), expectedToken)) {
      return jsonResponse({ success: false, error: "Acesso não autorizado." });
    }

    const allowedTypes = {
      pdf: "application/pdf",
      ofx: ["application/x-ofx", "application/ofx", "application/octet-stream", "text/plain"],
      csv: ["text/csv", "application/vnd.ms-excel", "application/csv", "text/plain", "application/octet-stream"]
    };

    const filename = String(data.filename || "extrato").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const extension = filename.split(".").pop().toLowerCase();
    const mimeType = String(data.mimeType || "");
    const fileBase64 = String(data.fileBase64 || "");

    if (!fileBase64 || !["pdf", "ofx", "csv"].includes(extension)) {
      return jsonResponse({ success: false, error: "Arquivo inválido." });
    }
    if (extension === "pdf" && mimeType !== allowedTypes.pdf) {
      return jsonResponse({ success: false, error: "Tipo de PDF inválido." });
    }
    if (extension !== "pdf" && !allowedTypes[extension].includes(mimeType)) {
      return jsonResponse({ success: false, error: "Tipo de arquivo inválido." });
    }
    if (fileBase64.length > Math.ceil(MAX_FILE_BYTES * 4 / 3) + 16) {
      return jsonResponse({ success: false, error: "Arquivo acima do limite permitido." });
    }

    const bytes = Utilities.base64Decode(fileBase64);
    if (!bytes.length || bytes.length > MAX_FILE_BYTES) {
      return jsonResponse({ success: false, error: "Tamanho de arquivo inválido." });
    }

    const blob = Utilities.newBlob(bytes, mimeType, filename);
    const business = String(data.businessName || "Não informado").slice(0, 150);
    const userName = String(data.userName || "Não informado").slice(0, 150);
    const userEmail = String(data.userEmail || "Não informado").slice(0, 254);
    const userId = String(data.userId || "Não informado").slice(0, 80);

    const subject = "Novo extrato para análise — " + business;
    const body =
      "Novo extrato enviado pelo painel Nexora.\n\n" +
      "Comércio: " + business + "\n" +
      "Responsável: " + userName + "\n" +
      "E-mail da conta: " + userEmail + "\n" +
      "ID da conta: " + userId + "\n\n" +
      "O arquivo está anexado.";

    GmailApp.sendEmail(DESTINATION_EMAIL, subject, body, {
      attachments: [blob],
      name: "Nexora"
    });

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("Falha no envio Nexora: " + String(error && error.message ? error.message : error));
    return jsonResponse({ success: false, error: "O Google não conseguiu encaminhar o e-mail." });
  }
}

function constantTimeEquals(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

function jsonResponse(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
