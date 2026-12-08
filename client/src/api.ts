export type Row = Record<string, any> & { _id: string };
let token = "";
export function setToken(value: string) {
  token = value;
}
export async function parseApiResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let json: { data?: T; error?: { message?: string } } = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(
        `API returned an invalid response (HTTP ${response.status}). Check that the API is running on the configured PORT.`,
      );
    }
  }
  if (!response.ok)
    throw new Error(
      json.error?.message ||
        `API request failed (HTTP ${response.status}). Check the server terminal and configured PORT.`,
    );
  if (!text || !Object.prototype.hasOwnProperty.call(json, "data"))
    throw new Error(
      `API returned an empty response (HTTP ${response.status}). Check that the client is connected to the API.`,
    );
  return json.data as T;
}
export async function api<T = any>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const key =
    method !== "GET" && !["PATCH", "DELETE"].includes(method)
      ? crypto.randomUUID()
      : "";
  const send = () =>
    fetch("/api/v1" + path, {
      method,
      credentials: "include",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  let response = await send();
  if (response.status === 401 && !path.startsWith("/auth/")) {
    const renewed = await fetch("/api/v1/auth/refresh", {
      method: "POST",
      credentials: "include",
    });
    if (renewed.ok) {
      token = (await parseApiResponse<{ token: string }>(renewed)).token;
      response = await send();
    }
  }
  return parseApiResponse<T>(response);
}
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const rupees = (paise: number | undefined) =>
  `₹${((paise || 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
export const paise = (rupees: string | number) =>
  Math.round(Number(rupees || 0) * 100);

export async function apiBlob(path: string): Promise<Blob> {
  const send = () => fetch('/api/v1' + path, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  let response = await send();
  if (response.status === 401 && !path.startsWith('/auth/')) {
    const renewed = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' });
    if (renewed.ok) {
      token = (await parseApiResponse<{ token: string }>(renewed)).token;
      response = await send();
    }
  }
  if (!response.ok) throw new Error(`API request failed (HTTP ${response.status}). Check that the server is running on the configured PORT.`);
  return response.blob();
}

export async function apiUpload(path: string, formData: FormData): Promise<unknown> {
  const send = () => fetch('/api/v1' + path, {
    method: 'POST',
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  let response = await send();
  if (response.status === 401 && !path.startsWith('/auth/')) {
    const renewed = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' });
    if (renewed.ok) {
      token = (await parseApiResponse<{ token: string }>(renewed)).token;
      response = await send();
    }
  }
  return parseApiResponse(response);
}
