import { describe, expect, it } from "vitest";
import { buildGeminiRequest } from "./review.cjs";

const baseRequest = {
  apiKey: "test-key-not-real",
  model: "gemini-3.5-flash-lite",
  system: "system text",
  user: "user text",
};

describe("AI review script", () => {
  describe("single Gemini call", () => {
    it("builds one generateContent request with no tools", () => {
      const { url, init } = buildGeminiRequest(baseRequest);
      expect(url).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      );
      expect(init.method).toBe("POST");
      const body = JSON.parse(init.body);
      expect(body.systemInstruction.parts[0].text).toBe("system text");
      expect(body.contents).toEqual([{ role: "user", parts: [{ text: "user text" }] }]);
      expect(body).not.toHaveProperty("tools");
      expect(body).not.toHaveProperty("toolConfig");
    });
  });

  describe("auth", () => {
    it("sends the key in the x-goog-api-key header, never in the URL or body", () => {
      const { url, init } = buildGeminiRequest(baseRequest);
      expect(init.headers["x-goog-api-key"]).toBe("test-key-not-real");
      expect(url).not.toContain("test-key-not-real");
      expect(url).not.toContain("key=");
      expect(init.body).not.toContain("test-key-not-real");
    });
  });
});
