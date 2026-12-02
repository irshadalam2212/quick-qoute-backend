import { ai } from "../config/gemini.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/apierror.js";

export const aiRepository = {
  async generateText(prompt: string) {
    if (!env.GEMINI_API_KEY) throw new ApiError(503, "AI generation is not configured.");
    try {
      return await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });
    } catch (error) {
      // Upstream details (status, quota, key problems) stay in the server log.
      console.error("Gemini request failed:", error);
      throw new ApiError(502, "The AI service is unavailable. Please try again shortly.");
    }
  },
};
