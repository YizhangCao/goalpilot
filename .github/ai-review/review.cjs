// AI PR review for .github/workflows/ai-review.yml (issue #39). It runs inside
// actions/github-script with no dependencies: no npm install and no app code.
// It makes one non-agentic Gemini generateContent call with no tools.
"use strict";

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

function buildGeminiRequest({ model, system, user }) {
  return {
    url: `${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent`,
    init: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
      }),
    },
  };
}

module.exports = { buildGeminiRequest };
