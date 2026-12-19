const KEY = () => process.env.MISTRAL_API_KEY!;
export const STT_MODEL = "voxtral-mini-latest";
export const LLM_MODEL = "mistral-medium-latest";

/** Speech-to-text with Voxtral (French). */
export async function transcribe(file: Blob, filename: string): Promise<string> {
  const fd = new FormData();
  fd.append("file", file, filename);
  fd.append("model", STT_MODEL);
  fd.append("language", "fr");
  const r = await fetch("https://api.mistral.ai/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${KEY()}` }, body: fd,
  });
  if (!r.ok) throw new Error(`Voxtral ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  return (j.text ?? "").trim();
}

/** Chat completion returning parsed JSON. */
export async function chatJSON<T>(system: string, user: string): Promise<T> {
  const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: LLM_MODEL, temperature: 0.1, response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
  });
  if (!r.ok) throw new Error(`Mistral ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  return JSON.parse(j.choices[0].message.content) as T;
}

export async function chatText(system: string, user: string): Promise<string> {
  const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: LLM_MODEL, temperature: 0.3,
      messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
  });
  if (!r.ok) throw new Error(`Mistral ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return (await r.json()).choices[0].message.content as string;
}
