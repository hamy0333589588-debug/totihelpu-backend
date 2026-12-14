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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "Missing GEMINI_API_KEY" });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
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

    const data = await r.json();
    if (!r.ok) {
      return res.status(502).json({ error: data?.error?.message || "Gemini API error" });
    }

    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    let result;
    try { result = JSON.parse(text); } catch { return res.status(502).json({ error: "Invalid AI response" }); }

    return res.status(200).json({ question: result.question, option: result.option, answer: result.answer, ...(mode === "detail" ? { explanation: result.explanation } : {}) });
  } catch (e) {
    return res.status(500).json({ error: e.message || "Internal error" });
  }
}

