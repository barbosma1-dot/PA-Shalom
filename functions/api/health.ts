import { jsonResponse } from "./admin/_shared";

export const onRequestGet: PagesFunction = async () => {
  return jsonResponse({ status: "ok" });
};
