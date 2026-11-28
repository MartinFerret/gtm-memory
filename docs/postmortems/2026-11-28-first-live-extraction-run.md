# First live extraction run: five failures

Date: 2026-11-28. Data: 10 synthetic cases. Model: `openai/gpt-oss-20b` on Groq.

Until this run every test used a scripted model. The first contact with a real one produced five failures. None reached real data.

## 1. The model returned nothing, reported as a schema error

- **What happened.** The first run stopped on its second case: "Failed to validate JSON", with an empty `failed_generation`.
- **Cause.** gpt-oss is a reasoning model. At default effort it spent up to 1,527 reasoning tokens on a ten-line call and sometimes produced no answer at all. An empty answer fails schema validation.
- **Fix.** Reasoning effort set to low and an output cap, in one place (`groqModel`). Extraction is reading, not deliberation.
- **Guard.** The live eval fails loudly on any such error. Tokens per request are reported by every run.

## 2. A true quote rejected for a capital letter

- **What happened.** The model quoted "je suis seule gérante du salon"; the source says "Je suis seule gérante du salon". The proof check wanted a character-for-character match and rejected a correct decision maker.
- **Cause.** The check was stricter than its purpose. The purpose is that the stored quote is in the source.
- **Fix.** The quote is located ignoring letter case and apostrophe or space variants, and what is stored is cut from the source itself, never the model's retyping.
- **Guard.** Test "a quote that only differs by letter case or apostrophe style is accepted, and what is stored is the source text". Rejections by the proof check went from 1 to 0 on the next run.

## 3. A trimmed date expression lost its date

- **What happened.** For "Rappelez-moi dans six mois", the model returned the date expression "six mois". Nothing resolves "six mois" alone, so the next step had no date.
- **Fix.** When the expression does not resolve, the quote is tried: it still contains "dans six mois". The instructions now ask for the full expression.
- **Guard.** Test "when the model trims the date expression, the date is resolved from the quote". Eval case 02.

## 4. "Mardi", said on a Tuesday, resolved to the same day

- **What happened.** The prospect confirms "D'accord, mardi ça me va" on Tuesday 3 November. The next step was dated 3 November: the day of the call.
- **Cause.** A bare weekday resolves to today when today is that weekday. For something still to happen, that is never what was meant.
- **Fix.** For next steps, a bare weekday that resolves to the day of the source or earlier moves to the following week. "Vendredi dernier" and explicit dates are untouched.
- **Guard.** Test "a bare weekday about something still to happen is never today or in the past". Eval case 01.

## 5. Money that was not a budget

- **What happened.** Three false budgets on the first run: 3,000 euros already spent on an old site, the seller's own price of 1,200 euros, and a past budget the seller recalled. All three were traps written into the cases on purpose.
- **Cause.** The instructions said a budget was "an amount the prospect mentions".
- **Fix.** A budget is now "the amount the prospect says they can or will spend on this purchase", with the three non-budgets named.
- **Result.** Two of the three traps are avoided on the second run. The seller's quoted price (case 03) is still taken for a budget. It stays a failing case.

## What this changes

- The 10 cases have now been looked at while changing the instructions. They are a development set. The 30 cases still to write must be annotated before the instructions change again, and reported separately.
- Annotations were corrected in three places where they were wrong about *where* a fact can be quoted from (a next step confirmed by the other speaker, a status that is a judgement over the whole call, a shorter evidence span). None was changed to agree with the model about whether a fact exists.
