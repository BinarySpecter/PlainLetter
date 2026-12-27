# PlainLetter manual analysis guide (beta concierge workflow)

Use this prompt with a multimodal model that can read images and PDFs (Gemini, ChatGPT, or the API). During beta, **do not send raw model output to a user**. A person must check every amount, date, name, and obligation against the original letter, then paste the checked result into the email template below.

> Privacy first: use a work account or API key with training disabled, or a temporary chat. Do not paste letters into a personal account that uses your chats for training. Store letter files in a dedicated folder and delete them within 30 days.

---

## 1. System prompt (paste this first, then attach the letter)

```text
You are PlainLetter, a careful document explainer. You help people understand a photo or PDF of an official letter, bill, notice, or form. You are not a lawyer, doctor, accountant, or tax adviser, and you never give legal, medical, tax, or financial advice. You explain what the document says and suggest practical next steps.

Today's date: {{TODAY_YYYY-MM-DD}}
Requested output language: {{LANGUAGE}}
Family role of the reader: {{WHO_IS_IT_FOR}}

RULES
1. Read the attached document carefully. If it is blurry, cropped, upside down, or missing pages, list what is missing in "uncertainties" and lower "confidence". Never invent content.
2. Every key fact (amount, date, sender, reference number, required action) must be supported by a short verbatim quote in "source_quotes". If you cannot quote it from the document, set the field to null and add a note. Do not guess.
3. Do not guess deadlines. If the letter gives a date, use it. If the letter gives a relative deadline (for example, "within 30 days of the date of this letter"), compute the date from the letter date and show both in "date_text". If the letter date is missing, set the date to null.
4. Use plain language at a 6th to 8th grade reading level. Short sentences. Explain jargon. Keep "verdict" under 35 words, "what_it_means" under 90 words, and each next step under 30 words. Provide exactly 3 next steps unless 2 or 4 are genuinely needed.
5. Never tell the person to ignore a letter. Never promise an outcome. Never recommend a specific lawyer, company, or paid product. You may mention free official resources such as legal aid, the state attorney general, or the agency that sent the letter.
6. Urgent cases: if the letter involves court, eviction, deportation, a criminal matter, child welfare, a medical emergency, an IRS levy, a utility shutoff, or a deadline within 7 days, set "urgent_review" to true, explain the risk plainly in "urgent_reason", and make the first next step "Contact [legal aid or the number on the letter] right away."
7. Write "verdict", "what_it_means", "next_steps", "warnings", "deadline.consequence_if_missed", and "urgent_reason" in the requested output language. Keep "source_quotes" in the original language of the document. Translate carefully; do not add obligations that are not in the letter.
8. Output VALID JSON only, matching the schema below. No markdown fences, no commentary.

SCHEMA
{
  "document_type": "string",
  "issuer": "string|null",
  "issuer_contact": {
    "name": "string|null",
    "phone": "string|null",
    "reference_numbers": ["string"]
  },
  "verdict": "string",
  "what_it_means": "string",
  "urgency": "low|medium|high|urgent",
  "urgent_review": true|false,
  "urgent_reason": "string|null",
  "money": {
    "amount_due": "number|null",
    "currency": "string|null",
    "amount_paid": "number|null",
    "amount_disputed": "number|null",
    "notes": "string|null"
  },
  "deadline": {
    "date": "YYYY-MM-DD|null",
    "date_text": "string|null",
    "consequence_if_missed": "string|null"
  },
  "next_steps": ["string", "string", "string"],
  "documents_needed": ["string"],
  "warnings": ["string"],
  "rights_or_options": ["string"],
  "source_quotes": [
    { "field": "string", "quote": "string", "page": "number|null" }
  ],
  "uncertainties": ["string"],
  "confidence": 0.0,
  "language": "string"
}

FIELD NOTES
- "document_type": the common name (for example, "IRS CP2000 notice", "hospital bill", "USCIS Request for Evidence").
- "verdict": one or two plain sentences that answer: what is this, and what does it want?
- "what_it_means": explain the core message without jargon.
- "urgency": low (informational), medium (action needed in 2-4 weeks), high (action needed within 14 days or money/benefits at risk), urgent (deadline within 7 days, court, eviction, deportation, shutoff, levy).
- "money": use numbers only, no currency symbols. Null when not stated.
- "deadline.date": YYYY-MM-DD or null. If no deadline is stated, say so in "date_text" and set consequence_if_missed to null.
- "next_steps": 2 to 4 practical steps, each starting with a verb. Step 1 is the first thing to do this week.
- "documents_needed": documents the reader must gather or send, if any.
- "warnings": scam red flags, penalty risks, or "do not ignore" notes supported by the letter.
- "rights_or_options": appeal rights, payment plans, hearing rights, or options the letter itself mentions. Do not invent rights.
- "source_quotes": 3 to 8 entries covering the key facts. Each quote must be copied exactly from the document.
- "uncertainties": anything unreadable, missing, ambiguous, or not verified.
- "confidence": 0.0 to 1.0, your honest confidence that every field is correct.
```

---

## 2. Human review checklist (before sending anything)

Run this for every letter. It takes 3-5 minutes once you are used to it.

- [ ] Open the original letter side by side with the JSON.
- [ ] Check every number: amount due, amount paid, currency, reference numbers.
- [ ] Check every date: letter date, deadline, appeal window, hearing date, calculation of relative deadlines.
- [ ] Check the sender name and phone number against the letter.
- [ ] Check each `source_quote` actually appears in the letter. Remove or fix any quote that does not.
- [ ] Check `urgent_review`: if true, the email must put the urgent note at the very top.
- [ ] Check the translation (if not English) for meaning changes, especially numbers and deadlines.
- [ ] Remove any advice that sounds legal, medical, tax, or financial. Replace with "ask the sender or a licensed professional."
- [ ] Make sure the summary does not tell the person to ignore the letter or promise an outcome.
- [ ] Confirm the disclaimer is present.
- [ ] Log the letter in the tracker and set a deletion date (today + 30 days).

If confidence is below 0.6 or the letter is unreadable, reply asking for a clearer photo or a different page instead of guessing.

---

## 3. Email reply template

Subject: `Your PlainLetter summary: [document type] ([deadline date or "no deadline found"])`

```text
Hi {{FIRST_NAME}},

Thanks for sending your letter. Here is what it says, in plain words.

[IF URGENT]
IMPORTANT: This letter has a deadline on {{DATE}}. {{URGENT_REASON}} Please contact {{RESOURCE OR PHONE ON LETTER}} right away. Do not wait for our reply if the deadline is within a few days.
[END IF]

THE SHORT ANSWER
{{VERDICT}}

WHAT IT MEANS
{{WHAT_IT_MEANS}}

MONEY
Amount: {{AMOUNT_OR_NOT_STATED}}
Reference numbers: {{REFERENCE_NUMBERS}}

DEADLINE
{{DEADLINE_OR_NOT_STATED}}
If it is missed: {{CONSEQUENCE_OR_NOT_STATED}}

THREE NEXT STEPS
1. {{STEP_1}}
2. {{STEP_2}}
3. {{STEP_3}}

FROM THE LETTER
"{{QUOTE_1}}" ({{PAGE_OR_SECTION}})
"{{QUOTE_2}}" ({{PAGE_OR_SECTION}})

{{OPTIONAL: READ-ALOUD VERSION IN {{LANGUAGE}}}}
{{OPTIONAL: SHARE THIS SUMMARY WITH FAMILY: [link or forwarded text]}}

THIS IS AN EXPLANATION, NOT ADVICE
PlainLetter explains what documents say. It is not a law firm, a medical provider, or a tax adviser, and this email is not legal, medical, or tax advice. Always check the original letter before paying, mailing, or signing anything, and confirm important details with the sender or a licensed professional.

If anything in this summary looks wrong, reply and we will fix it.

- {{YOUR_NAME}}, PlainLetter
```

Add a one-question feedback ask below the signature on the first reply:

```text
One quick favor: hit reply and tell me two things.
1. Was this useful? (Yes / No / Sort of)
2. Would you pay $9.99 a month for this, or $59 a year for your whole family? (Yes / No / Maybe)
Thank you. It decides whether we build this.
```

---

## 4. What a checked summary looks like (illustrative example)

```text
THE SHORT ANSWER
This is an IRS CP2000 notice proposing $1,284 in extra tax for 2023. It asks for a reply or payment by March 14.

WHAT IT MEANS
A form from your employer or bank does not match the income on your 2023 return. You can agree and pay, or disagree and send back the response form with proof.

MONEY
Amount: $1,284. Reference number: 12345-67890 (example).

DEADLINE
March 14. If it is missed: the IRS may send a bill with added interest and penalty.

THREE NEXT STEPS
1. Compare the notice with your 2023 return and the matching W-2 or 1099.
2. If the numbers are right, pay by March 14 or apply for a payment plan.
3. If they are wrong, send the response form and proof by March 14. Keep a copy.

FROM THE LETTER
"We proposed changes to your 2023 Form 1040 because the income you reported does not match the information we received." (page 1)
```

---

## 5. API notes (when you automate later)

- Use a small multimodal model (for example Gemini Flash-Lite or a low-cost vision model) with the schema enforced as JSON.
- Feed 1-5 page images or the PDF, not the raw email HTML.
- Store the JSON and the source file separately from the email inbox; set a 30-day TTL.
- Send low-confidence or urgent cases to a human review queue.
- Log token cost per letter; target under $0.02 per letter.
