const MODEL = "gemini-3.5-flash-lite";

const BASE_RULES =
  "Bạn là công cụ giải câu hỏi từ hình ảnh. Đọc câu hỏi trong ảnh và trả về JSON theo schema. " +
  "'question' là phần tóm tắt câu hỏi rất ngắn (tối đa 15 từ). 'option' là ký hiệu lựa chọn đúng " +
  "(A, B, C, D; để chuỗi rỗng nếu không có lựa chọn). 'answer' là nội dung đáp án ngắn gọn. ";

const INSTRUCTIONS = {
  fast:
    BASE_RULES +
    "Để 'explanation' là chuỗi rỗng. Tuyệt đối không giải thích, không lời dẫn, không thêm văn bản nào khác.",
  detail:
    BASE_RULES +
    "'explanation' là lời giải từng bước ngắn gọn, dễ hiểu (đánh số 1., 2., 3.), không lời dẫn thừa.",
};

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    question: { type: "STRING" },
    option: { type: "STRING" },
    answer: { type: "STRING" },
    explanation: { type: "STRING" },
  },
  required: ["question", "option", "answer", "explanation"],
};
const API_ERROR = {
  option: "Lỗi API",
  answer: "API Key không hợp lệ hoặc hết lượt miễn phí. Vào Tệp > iCloud Drive > Shortcuts > gogi_key.txt để sửa lại.",
};

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
  res.setHeader("Access-Control-Max-Age", "86400");
}

export default async function handler(req, res) {
  setCors(res);

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const clientKey = body && typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  const isMobile = body && body.source === "mobile";
  const apiKey = clientKey || (isMobile ? (process.env.GEMINI_API_KEY || "").trim() : "");
  if (!apiKey) {
    return res.status(200).json({
      option: "Lỗi Key",
      answer: "Chưa có API Key. Hãy xóa file gogi_key.txt trong iCloud và chạy lại.",
    });
  }
  let image = body && body.image;
  if (!image || typeof image !== "string") {
    return res.status(400).json({ error: "Missing 'image' (base64 JPEG string)" });
  }
  const mode = body.mode === "detail" ? "detail" : "fast";
  image = image.replace(/^data:image\/\w+;base64,/, "");

  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: INSTRUCTIONS[mode] }] },
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: "image/jpeg", data: image } },
                { text: mode === "detail" ? "Giải câu hỏi trong ảnh kèm lời giải từng bước." : "Trả về đáp án cuối cùng của câu hỏi trong ảnh." },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
      }
    );

    if (!r.ok) {
      const errData = await r.json().catch(() => ({}));
      const detail = errData?.error?.message || r.statusText || r.status;
      return res.status(200).json({
        option: "Lỗi API",
        answer: `Lỗi Google (${r.status}): ${detail}. Hãy kiểm tra lại API Key trong Tệp > iCloud Drive > Shortcuts > gogi_key.txt.`,
      });
    }
    const data = await r.json();

    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    let result;
    try { result = JSON.parse(text); } catch { return res.status(502).json({ error: "Invalid AI response" }); }

    return res.status(200).json({ question: result.question, option: result.option, answer: result.answer, ...(mode === "detail" ? { explanation: result.explanation } : {}) });
  } catch (e) {
    return res.status(200).json(API_ERROR);
  }
}

