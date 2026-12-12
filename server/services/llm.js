/**
 * Server-side AI Synthesis (Groq LLaMA 3.3 70B or Google Gemini 2.0 Flash)
 * Generates grounded architecture summaries and 3 file-specific interview questions.
 * Falls back cleanly to deterministic heuristics if no API key is configured.
 */

export async function generateGroundedInsights({ repoName, language, description, keyFiles, commitMessages, testFiles }) {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  const prompt = `You are a senior staff engineer evaluating a candidate's GitHub repository "${repoName}" (${language}).
Description: ${description || 'N/A'}
Key source files: ${keyFiles.slice(0, 6).join(', ') || 'None detected'}
Test files: ${testFiles.slice(0, 5).join(', ') || 'None detected'}
Recent commits: ${commitMessages.slice(0, 8).join(' | ')}

Return ONLY valid JSON with:
{
  "summary": "2 concise sentences summarizing the architecture and engineering quality.",
  "questions": [
    "Question 1 referencing a specific file or commit above",
    "Question 2 probing an architectural trade-off or failure mode",
    "Question 3 probing testing, scaling, or security"
  ]
}`;

  if (groqKey) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
          response_format: { type: 'json_object' },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
        if (parsed.summary && Array.isArray(parsed.questions) && parsed.questions.length >= 3) {
          return { summary: parsed.summary, questions: parsed.questions.slice(0, 3), engine: 'groq-llama-3.3' };
        }
      }
    } catch {
      // Fall through to Gemini / deterministic
    }
  }

  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const parsed = JSON.parse(rawText);
        if (parsed.summary && Array.isArray(parsed.questions) && parsed.questions.length >= 3) {
          return { summary: parsed.summary, questions: parsed.questions.slice(0, 3), engine: 'gemini-2.0-flash' };
        }
      }
    } catch {
      // Fall through to deterministic
    }
  }

  const topFile = keyFiles[0] || 'the main entry module';
  const secondFile = keyFiles[1] || 'the service layer';
  const lastMsg = commitMessages[0] || 'recent updates';

  return {
    summary:
      description ||
      `${language} repository containing ${keyFiles.length} key source modules and ${testFiles.length} test files across ${commitMessages.length} recent commits.`,
    questions: [
      `In ${topFile}, what architectural trade-off did you make, and what breaks first at 10x traffic?`,
      `Your recent commit ("${lastMsg.slice(0, 55)}") modified ${repoName}—how did you verify it introduced zero regressions?`,
      testFiles.length
        ? `Looking at ${testFiles[0]}, what real failure mode were you trying to catch, and what remains untested?`
        : `No automated tests were detected in ${repoName}—how would you deterministically test ${secondFile}?`,
    ],
    engine: 'deterministic-rubric',
  };
}
