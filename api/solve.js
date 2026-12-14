const MODEL = "gemini-3.5-flash-lite";

const SYSTEM_INSTRUCTION =
  "Bạn là công cụ giải câu hỏi từ hình ảnh. Đọc câu hỏi trong ảnh và chỉ trả về đáp án cuối cùng " +
  "dưới dạng JSON theo schema. 'option' là ký hiệu lựa chọn đúng (ví dụ A, B, C, D; để chuỗi rỗng nếu " +
  "câu hỏi không có lựa chọn). 'answer' là nội dung đáp án ngắn gọn. Tuyệt đối không giải thích, " +
  "không lời dẫn, không thêm văn bản nào khác.";

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    option: { type: "STRING" },
    answer: { type: "STRING" },
  },
  required: ["option", "answer"],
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
  image = image.replace(/^data:image\/\w+;base64,/, "");

  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: "image/jpeg", data: image } },
                { text: "Trả về đáp án cuối cùng của câu hỏi trong ảnh." },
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

    return res.status(200).json({ option: result.option, answer: result.answer });
  } catch (e) {
    return res.status(500).json({ error: e.message || "Internal error" });
  }
}
