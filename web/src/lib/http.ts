export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: CORS });
export const options = () => new Response(null, { status: 204, headers: CORS });
export const fail = (e: unknown, status = 500) => {
  console.error(e);
  return json({ error: e instanceof Error ? e.message : String(e) }, status);
};
