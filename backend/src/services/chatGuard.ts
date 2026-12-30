import type { MessageModerationCategory } from "./messageModeration.service";

// Normalise only a copy. The original stays intact for legitimate messages.
function clean(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{Cf}\u034f\ufe00-\ufe0f\u20e3]/gu, "")
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[。｡·•]/g, ".")
    .replace(/\s+/g, " ")
    .trim();
}

function link(text: string) {
  const value = text
    .replace(/\s*[(\[{]\s*(?:dot|\.)\s*[)\]}]\s*/g, ".")
    .replace(
      /\.\s+(?=(?:com|org|net|xyz|ng|shop|app|io|co|dev|online)\b)/g,
      ".",
    )
    .replace(/\bc\s+o\s+m\b/g, "com")
    .replace(/\bpolka dot\b/g, "polka-dot")
    .replace(/\s+dot\s+/g, ".");
  return (
    /\b[a-z][a-z0-9+.-]{0,40}:\/\/|\b(?:h\s*[tx]\s*[tx]\s*p\s*s?|ftp|tg|whatsapp|mailto|tel|sms|javascript)\s*:/i.test(
      value,
    ) ||
    /(?:^|\s)(?:\/\/|www\s+)[\w-]+[./]|\bdata:(?:image|text|application)\//.test(
      value,
    ) ||
    /\bw\s*w\s*w\s*\./.test(value) ||
    /(?:^|[^\p{L}\d-])[\p{L}\d-]{1,63}\.(?:[\p{L}]{2,63}|xn--[a-z0-9-]+)(?![\p{L}\d])/u.test(
      value,
    ) ||
    /[\p{L}\d]\s+\.\s*(?:com|net|org|ng|biz|me|ly|co|io|app|shop|xyz|gg|link|dev|site|info|online|store|edu|tech|uk|us)\b/u.test(
      value,
    ) ||
    /\b(?:\d{1,3}\s*\.\s*){3}\d{1,3}\b/.test(value) ||
    /\b(?:wa|t|bit|x|fb|instagram|facebook|tinyurl|tiktok|twitter)\s*\.\s*(?:m\s*e|l\s*y|c\s*o\s*m?)\b/.test(
      value,
    )
  );
}

function social(text: string) {
  const t = text
    .replace(/\bf[\s._-]*b\b/g, "fb")
    .replace(
      /\bf[\s._-]*a[\s._-]*c[\s._-]*e[\s._-]*b[\s._-]*o[\s._-]*o[\s._-]*k\b/g,
      "facebook",
    )
    .replace(/\bi[\s._-]*g\b/g, "ig")
    .replace(
      /\bi[\s._-]*n[\s._-]*s[\s._-]*t[\s._-]*a(?:[\s._-]*g[\s._-]*r[\s._-]*a[\s._-]*m)?\b/g,
      "instagram",
    );
  return (
    /\b(?:follow|add|find|search|dm|message|reach)\s+(?:me\s+)?(?:on\s+)?(?:x|ig|fb|instagram|facebook|twitter)\b/.test(
      t,
    ) ||
    /@\s*[\p{L}_]|@[\d._]+[\p{L}_]|@\d{6,}/u.test(t) ||
    /\b(?:ig|fb|insta(?:gram)?|facebook|twitter|snap(?:chat)?|tiktok|telegram|discord|threads)\s*(?:[:=/]|(?:(?:username|handle|user|id|name|page)\b\s*)?(?:is\b|at\b))\s*[\w.]/.test(
      t,
    ) ||
    /\b(?:ig|fb|insta(?:gram)?|facebook|twitter|snapchat|tiktok|telegram|discord|threads)\s+(?!(?:app|logo|notifications?|installed|on|and|or|support|lite|keeps|works|does|videos?)\b)[a-z_][\w.]{1,}/.test(
      t,
    ) ||
    /\b(?:my x|x (?:handle|username|account|page)|my (?:handle|username)|(?:follow|find|dm|add|message|search) me on x)\b|\bx\s*[:=]\s*[a-z_]|^(?:x is |x )(?!(?:is|size|large|small|inch|cm|mm|by)\b)[a-z_][\w.]+$|\bx [a-z]\w*[_\d]\w*/.test(
      t,
    ) ||
    /\b[\w.]+\s+(?:on|via)\s+(?:x|ig|fb|twitter|instagram|facebook|tiktok|snapchat)\s*$/.test(
      t,
    )
  );
}

const words = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];
function digits(text: string) {
  return (
    text
      .replace(
        /\b(?:oh|zero|one|two|three|four|five|six|seven|eight|nine)\b/g,
        (w) => (w === "oh" ? "0" : String(words.indexOf(w))),
      )
      .replace(/(?<=\d)o+(?=\d)|\bo(?=\d)|(?<=\d)o\b/g, (s) =>
        "0".repeat(s.length),
      )
      .replace(/\b(double|triple)\s*(\d)/g, (_, n, d) =>
        d.repeat(n === "double" ? 2 : 3),
      )
      .match(/\d+/g) ?? []
  );
}

// History is chronological, scoped to this sender and this thread by the caller.
// Never penalise a new message for a match entirely in history.
export function chatGuard(
  body: string,
  history: string[] = [],
): MessageModerationCategory | null {
  const t = clean(body);
  const previous = history.slice(-16).map(clean);
  if (link(t)) return "external_link";
  if (social(t)) return "external_username";
  const tail = previous.slice(-3).join(" ").slice(-100);
  if (/(?:\.|\bdot|\[dot\])$/.test(tail) || /^(?:\.|dot\b|\[dot\])/.test(t)) {
    if (link(tail + t)) return "external_link";
  }
  if (
    /^(?:com|ng|net|org|ly|io|app|co|xyz)(?:\/\S*)?$/.test(t) &&
    /^[\w-]{2,63}$/.test(previous.at(-1) ?? "")
  )
    return "external_link";
  if (
    /(?:\b(?:ig|insta|instagram|facebook|fb|twitter|my x|handle|username)\s*(?:is|:|=)?|@)$/.test(
      tail,
    ) &&
    /^[a-z_][\w.]{1,29}$/.test(t) &&
    !/^(?:app|logo|installed|notifications?)$/.test(t)
  )
    return "external_username";

  const payment =
    /\b(?:o[\s.-]*pay|palm[\s.-]*pay|kuda|moniepoint|bank|acct|account|transfer|gtb|uba|access bank)\b/;
  const parts = digits(t);
  if (!parts.length) return null;
  const current = parts.join("");
  const bank = payment.test(t) || payment.test(tail);
  if (
    /\b\d{10}\b/.test(t) &&
    !/\b(?:order|receipt|reference|ref|tracking)\b/.test(t)
  )
    return "bank_details";
  if (
    bank &&
    current.length >= 10 &&
    !parts.every((g) => /^[1-9]\d{1,4}00$/.test(g))
  )
    return "bank_details";
  if (/^(?:\d[\s.-]*){10}$/.test(t)) return "bank_details";

  // Work backwards from each new group. Keep the search bounded to one
  // national or international number, even in a large message.
  const past = previous.flatMap(digits).slice(-13);
  const groups = past.concat(parts);
  for (let end = past.length; end < groups.length; end++) {
    let n = "";
    for (let i = end; i >= 0; i--) {
      n = groups[i] + n;
      if (n.length > 13) break;
      if (n.length < 10) continue;
      if (
        i < past.length &&
        !/[#@]/.test(t) &&
        groups.slice(i, end + 1).every((g) => /^[1-9]\d{1,4}00$/.test(g))
      )
        continue;
      if (
        n.length === 10 &&
        !/^[789][01]/.test(n) &&
        (bank || (end - i >= 2 && /#\d/.test(t) && /#\d/.test(tail)))
      )
        return "bank_details";
      if (/^(?:2340?|0)[789][01]\d{8}$/.test(n)) return "phone_number";
      if (/^[789][01]\d{8}$/.test(n)) {
        // Two common rounded prices can look like a trunkless phone.
        if (
          i + 1 === end &&
          groups[i].length === 5 &&
          groups[end].length === 5 &&
          groups[i].endsWith("00") &&
          groups[end].endsWith("00") &&
          !/[#@]/.test(t)
        )
          continue;
        return "phone_number";
      }
    }
  }
  return null;
}
