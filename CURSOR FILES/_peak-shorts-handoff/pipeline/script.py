"""Rewrite a Reddit story into a tight 45-58s narration.

No LLM is configured on this box, so this uses a deterministic hook +
condense + anonymize pipeline. If OPENAI_API_KEY or ANTHROPIC_API_KEY is
later present in the environment, `rewrite_story` will try that first.
"""

from __future__ import annotations

import os
import random
import re
from dataclasses import dataclass

from . import config
from .reddit import Post

REPLACEMENT_NAMES = [
    "Alex", "Jordan", "Taylor", "Casey", "Morgan", "Riley", "Avery", "Quinn",
    "Jamie", "Cameron", "Drew", "Reese", "Skyler", "Parker", "Charlie",
    "Sage", "Rowan", "Peyton", "Finley", "Harper", "Quinn", "Reese",
]

PET_NAMES = ["Bella", "Milo", "Coco", "Teddy", "Pepper", "Olive", "Rusty", "Daisy"]

# Common given names to anonymize. Intentionally includes many everyday names
# and a few that show up often in these subs. Surnames are handled separately.
COMMON_FIRST_NAMES = {
    "aaron", "abby", "abigail", "adam", "adrian", "agnes", "alan", "albert",
    "alex", "alexander", "alexandra", "alexis", "alice", "alicia", "alison",
    "amanda", "amber", "amelia", "amy", "andrea", "andrew", "andy", "angel",
    "angela", "angie", "anna", "anne", "annie", "anthony", "antonio", "april",
    "aria", "arthur", "ashley", "audrey", "austin", "barbara", "barry", "becky",
    "ben", "benjamin", "beth", "betty", "beverly", "bill", "billy", "bob",
    "bobby", "brad", "bradley", "brandon", "brenda", "brian", "brianna",
    "brittany", "bruce", "bryan", "caleb", "calvin", "camila", "carl", "carla",
    "carlos", "carol", "caroline", "carolyn", "carrie", "carter", "catherine",
    "cathy", "chad", "charles", "charlie", "charlotte", "chase", "chelsea",
    "cherie", "cheryl", "chloe", "chris", "christian", "christina", "christine",
    "christopher", "cindy", "claire", "clara", "clarence", "claudia", "clayton",
    "cliff", "clinton", "colin", "colleen", "connie", "connor", "corey", "cory",
    "craig", "crystal", "curtis", "cynthia", "daisy", "dakota", "dale", "dallas",
    "damian", "dan", "dana", "daniel", "danielle", "danny", "darren", "darryl",
    "dave", "david", "dean", "debbie", "deborah", "debra", "denise", "dennis",
    "derek", "diana", "diane", "diego", "dominic", "don", "donald", "donna",
    "dorothy", "doug", "douglas", "drew", "dustin", "dylan", "eddie", "edgar",
    "edith", "edward", "edwin", "eileen", "elaine", "elena", "eli", "elias",
    "elijah", "eliza", "elizabeth", "ella", "ellen", "ellie", "emily", "emma",
    "eric", "erica", "erik", "erin", "ernest", "ethan", "eugene", "eva", "evan",
    "evelyn", "faith", "felicia", "felix", "fernando", "fiona", "florence",
    "frances", "francis", "frank", "franklin", "fred", "frederick", "gabriel",
    "gabriela", "gary", "gavin", "gayle", "gene", "geoffrey", "george", "georgia",
    "gerald", "gina", "glen", "glenn", "gloria", "gordon", "grace", "graham",
    "grant", "greg", "gregory", "gwen", "hank", "hanna", "hannah", "harold",
    "harry", "harvey", "hazel", "heather", "heidi", "helen", "henry", "holly",
    "howard", "hunter", "ian", "isaac", "isabel", "isabella", "ivan", "ivy",
    "jack", "jackie", "jackson", "jacob", "jake", "james", "jamie", "jane",
    "janet", "janice", "jared", "jason", "jay", "jean", "jeff", "jeffrey",
    "jenna", "jennifer", "jenny", "jeremy", "jerome", "jerry", "jesse", "jessica",
    "jill", "jim", "jimmy", "joan", "joanna", "jodi", "joe", "joel", "john",
    "johnny", "jon", "jonathan", "jordan", "jorge", "jose", "joseph", "josh",
    "joshua", "joyce", "juan", "judith", "judy", "julia", "julian", "julie",
    "justin", "kara", "karen", "kate", "katelyn", "katherine", "kathleen",
    "kathryn", "kathy", "katie", "katrina", "kayla", "keith", "kelly", "kelsey",
    "ken", "kennedy", "kenneth", "kenny", "kevin", "kim", "kimberly", "kirk",
    "kristen", "kristin", "kristina", "kurt", "kyle", "lacey", "lance", "larry",
    "laura", "lauren", "laurie", "lawrence", "leah", "lee", "leo", "leon",
    "leonard", "leslie", "levi", "lewis", "liam", "lillian", "lily", "linda",
    "lindsay", "lisa", "liz", "lizzie", "logan", "lois", "lori", "louis",
    "louise", "lucas", "lucia", "lucy", "luis", "luke", "lydia", "lynn",
    "maddy", "madison", "maggie", "manuel", "marc", "marco", "marcus",
    "margaret", "maria", "mariah", "marie", "marilyn", "mario", "marisa",
    "mark", "martha", "martin", "marty", "marvin", "mary", "mason", "matt",
    "matthew", "maureen", "max", "megan", "melanie", "melinda", "melissa",
    "melvin", "mia", "michael", "michele", "michelle", "miguel", "mike",
    "miles", "mindy", "miranda", "misty", "mitchell", "molly", "monica",
    "morgan", "nancy", "naomi", "natalie", "nathan", "nathaniel", "neil",
    "nelson", "nicholas", "nick", "nicole", "nina", "noah", "noel", "nora",
    "norma", "norman", "oliver", "olivia", "oscar", "owen", "paige", "pam",
    "pamela", "patricia", "patrick", "patsy", "patty", "paul", "paula",
    "peggy", "penny", "perry", "peter", "phil", "philip", "phillip", "phoebe",
    "phyllis", "preston", "priscilla", "quinn", "rachel", "ralph", "ramon",
    "randy", "ray", "raymond", "rebecca", "regina", "renee", "rex", "rhonda",
    "ricardo", "rich", "richard", "rick", "ricky", "rita", "rob", "robbie",
    "robert", "roberto", "robin", "roger", "roland", "ron", "ronald", "ronnie",
    "rosa", "rose", "rosemary", "ross", "roy", "russell", "ruth", "ryan",
    "samantha", "sam", "samuel", "sandra", "sandy", "sara", "sarah", "scott", "sean",
    "sebastian", "sergio", "seth", "sharon", "shaun", "shawn", "sheila",
    "shelby", "shelly", "sherri", "sherry", "shirley", "sidney", "sierra",
    "simon", "sofia", "sonia", "sophia", "stacey", "stacy", "stan", "stanley",
    "stella", "stephanie", "stephen", "steve", "steven", "stuart", "sue",
    "susan", "suzanne", "sydney", "sylvia", "tamara", "tammy", "tanner",
    "tanya", "tara", "taylor", "ted", "teresa", "terrance", "terrence", "terry",
    "theresa", "thomas", "tiffany", "tim", "timothy", "tina", "todd", "tom",
    "tommy", "tony", "tracey", "traci", "tracy", "travis", "trent", "trevor",
    "tricia", "troy", "tyler", "tyrone", "valerie", "vanessa", "vera", "vernon",
    "veronica", "vicki", "vickie", "victor", "victoria", "vincent", "viola",
    "violet", "virginia", "vivian", "wade", "wallace", "walt", "walter",
    "wanda", "warren", "wayne", "wendy", "wesley", "whitney", "will",
    "william", "willie", "willow", "wyatt", "xavier", "yolanda", "yvonne",
    "zach", "zachary", "zoe",
}

# Do not treat these capitalized words as names.
NAME_STOPWORDS = {
    "i", "i'm", "im", "i'll", "i've", "i'd", "we", "our", "my", "the", "a", "an",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    "january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december",
    "christmas", "thanksgiving", "halloween", "easter", "xmas",
    "mom", "dad", "mother", "father", "grandma", "grandpa", "aunt", "uncle",
    "brother", "sister", "cousin", "son", "daughter", "husband", "wife",
    "boyfriend", "girlfriend", "roommate", "neighbor", "boss", "teacher",
    "english", "spanish", "french", "german", "italian", "chinese", "japanese",
    "american", "british", "canadian", "mexican", "irish", "indian",
    "google", "facebook", "instagram", "reddit", "youtube", "tiktok", "chatgpt",
    "wifi", "iphone", "android", "amazon", "uber", "netflix", "spotify",
    "hello", "kitty", "kindle", "corolla", "honda", "toyota", "ford", "tesla",
    "aita", "aitah", "wibta", "wibtah", "tifu", "update", "edit", "tl", "dr",
    "mr", "mrs", "ms", "ok", "okay", "tv", "ps", "pc", "ai", "id", "usa", "uk",
    "new", "york", "los", "angeles", "san", "francisco", "las", "vegas",
    "true", "off", "my", "chest", "malicious", "compliance", "petty", "revenge",
    "she", "he", "they", "we", "you", "it", "her", "his", "him", "them", "their",
    "and", "or", "but", "then", "now", "so", "if", "when", "after", "before",
    "this", "that", "these", "those", "there", "here", "what", "who", "why",
    "how", "yes", "no", "not", "just", "with", "from", "into", "onto", "over",
    "also", "very", "too", "still", "even", "only", "because", "while", "until",
    "would", "could", "should", "will", "shall", "been", "being", "have", "has",
    "had", "did", "does", "were", "was", "are", "is", "am", "be", "to", "of",
    "in", "on", "at", "for", "as", "by", "about", "than", "once", "every",
    "each", "all", "some", "any", "hi", "hello", "hey", "please", "thanks",
    "thank", "well", "oh", "okay", "right", "left", "next", "last", "first",
    "second", "today", "yesterday", "tomorrow", "maybe", "really", "already",
}

ABBREV = [
    (re.compile(r"\bAITAH\b", re.I), "was I wrong"),
    (re.compile(r"\bAITA\b", re.I), "was I wrong"),
    (re.compile(r"\bWIBTAH\b", re.I), "would I be wrong"),
    (re.compile(r"\bWIBTA\b", re.I), "would I be wrong"),
    (re.compile(r"\bTIFU\b", re.I), "I messed up"),
    (re.compile(r"\bTIL\b"), "I learned"),
    (re.compile(r"\bIMO\b"), "I think"),
    (re.compile(r"\bIMHO\b"), "I think"),
    (re.compile(r"\bTBH\b", re.I), "honestly"),
    (re.compile(r"\bIDK\b", re.I), "I don't know"),
    (re.compile(r"\bIRL\b"), "in real life"),
    # Possessive already present: do not double "my".
    (re.compile(r"\b(?:my|our)\s+DH\b", re.I), "my husband"),
    (re.compile(r"\b(?:my|our)\s+DW\b", re.I), "my wife"),
    (re.compile(r"\b(?:my|our)\s+SO\b"), "my partner"),  # case-sensitive: do not match "my so"
    (re.compile(r"\b(?:my|our)\s+BFs?\b", re.I), "my boyfriend"),
    (re.compile(r"\b(?:my|our)\s+GFs?\b", re.I), "my girlfriend"),
    (re.compile(r"\b(?:my|our)\s+MIL\b", re.I), "my mother-in-law"),
    (re.compile(r"\b(?:my|our)\s+FIL\b", re.I), "my father-in-law"),
    (re.compile(r"\b(?:my|our)\s+SIL\b", re.I), "my sister-in-law"),
    (re.compile(r"\b(?:my|our)\s+BIL\b", re.I), "my brother-in-law"),
    (re.compile(r"\bDH\b"), "my husband"),
    (re.compile(r"\bDW\b"), "my wife"),
    (re.compile(r"\bMIL\b"), "my mother-in-law"),
    (re.compile(r"\bFIL\b"), "my father-in-law"),
    (re.compile(r"\bSIL\b"), "my sister-in-law"),
    (re.compile(r"\bBIL\b"), "my brother-in-law"),
    (re.compile(r"\bGMIL\b"), "my grandmother-in-law"),
    (re.compile(r"\bSMIL\b"), "my stepmother-in-law"),
    (re.compile(r"\blive w\b", re.I), "live with"),
    (re.compile(r"\bw my\b", re.I), "with my"),
    (re.compile(r"\bwould I be if\b", re.I), "would I be wrong if"),
]

META_LINE_RE = re.compile(
    r"^\s*("
    r"throwaway|first time poster|long[- ]time lurker|on mobile|"
    r"sorry for (the )?(format|formatting|english|errors)|"
    r"english is not|excuse (my|the) english|using a translator|"
    r"not sure if this belongs|this is my first post|"
    r"i never post|bit of a lurker|sorry for some errors|"
    r"never done one of these|first time posting|throw away"
    r").*$",
    re.I,
)

AGE_GENDER_RE = re.compile(
    r"\(?\b\d{1,2}\s*[fm]\b\)?",
    re.I,
)
# "I (32f)" / "my sister (34)" / "Lucy (10f)"
PAREN_AGE_RE = re.compile(
    r"\s*\((\d{1,2}\s*[fm]?|mid[- ]?\d0s)\)",
    re.I,
)

EMAIL_RE = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
PHONE_RE = re.compile(r"\b(?:\+?\d{1,2}\s*)?(?:\(?\d{3}\)?[\s.-]*)\d{3}[\s.-]*\d{4}\b")
ADDRESS_RE = re.compile(
    r"\b\d{1,5}\s+[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*\s+"
    r"(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Lane|Ln\.?)\b"
)
USERNAME_RE = re.compile(r"(?:u/|/u/|@)[A-Za-z0-9_-]+")
URL_RE = re.compile(r"https?://\S+|www\.\S+", re.I)

CONFLICT_WORDS = re.compile(
    r"\b("
    r"yelled|screamed|refused|stole|stolen|fired|kicked|blocked|lied|cheated|"
    r"karma|police|lawyer|refund|evict|dumped|betrayed|slammed|honked|"
    r"demanded|threatened|gaslight|walked out|cut (him|her|them) off|"
    r"never again|last straw|finally|revenge|petty|exacted|smirk|"
    r"payment|stopped paying|cheap|unannounced|borrowed|lent|"
    r"wrong|asshole|guilt|confront"
    r")\b",
    re.I,
)

CLOSING_WORDS = re.compile(
    r"\b("
    r"so was i wrong|aita|would i be|i don't regret|no regrets|"
    r"i would do it again|the last i heard|they never|"
    r"i slept great|worth it|that's the last"
    r")\b",
    re.I,
)

SKIP_SENTENCE_RE = re.compile(
    r"(comments? are (welcome|open)|vote below|edit to fix|thanks for reading|"
    r"sorry this is long|if you read this far|hit (me )?up in the comments|"
    r"i will update|update will be|cross[- ]posted|edited for clarity|"
    r"thank you to anyone who|takes the time to read|there is much more to this story|"
    r"i have tried my best to shorten|this is my first (post|time))",
    re.I,
)


@dataclass
class Script:
    text: str
    hook: str
    word_count: int
    method: str
    anonymized_names: dict[str, str]
    source_post_id: str
    source_subreddit: str


def _rng_for(post_id: str) -> random.Random:
    return random.Random(post_id or "seed")


def clean_whitespace(text: str) -> str:
    text = text.replace("\u2018", "'").replace("\u2019", "'")
    text = text.replace("\u201c", '"').replace("\u201d", '"')
    text = text.replace("\u2013", "-").replace("\u2014", "-").replace("\u2026", "...")
    text = text.replace("&amp;", "&")
    text = re.sub(r"\*+", "", text)
    text = re.sub(r"^>\s?", "", text, flags=re.M)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def expand_abbreviations(text: str) -> str:
    for pattern, repl in ABBREV:
        text = pattern.sub(repl, text)
    return text


def strip_meta(text: str) -> str:
    kept = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            kept.append("")
            continue
        if META_LINE_RE.match(line):
            continue
        if re.match(r"^(EDIT|UPDATE|ETA)\s*\d*\s*:\s*$", line, re.I):
            kept.append(line)
            continue
        kept.append(line)
    text = "\n".join(kept)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def split_tldr_and_updates(text: str) -> tuple[str, list[str], list[str]]:
    tldrs: list[str] = []
    updates: list[str] = []
    body_lines: list[str] = []
    for block in re.split(r"\n{2,}", text):
        block = block.strip()
        if not block:
            continue
        if re.match(r"^\s*tl;?dr\b", block, re.I):
            tldrs.append(re.sub(r"^\s*tl;?dr\s*[:\-]?\s*", "", block, flags=re.I).strip())
            continue
        if re.match(r"^\s*(edit|update|eta)\b", block, re.I):
            cleaned = re.sub(
                r"^\s*(edit|update|eta)\s*\d*\s*[:\-]\s*",
                "",
                block,
                flags=re.I,
            ).strip()
            if cleaned:
                updates.append(cleaned)
            continue
        body_lines.append(block)
    return "\n\n".join(body_lines), tldrs, updates


def sentences(text: str) -> list[str]:
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return []
    # Protect common abbreviations from splits.
    hid = text
    hid = re.sub(r"\b(Mr|Mrs|Ms|Dr|Prof|Jr|Sr|vs|etc|No)\.", r"\1<prd>", hid)
    parts = re.split(r"(?<=[.!?])\s+", hid)
    out = []
    for p in parts:
        s = p.replace("<prd>", ".").strip()
        s = s.strip(" -")
        if s:
            out.append(s)
    return out


def normalize_sentence(s: str) -> str:
    s = re.sub(r"\bI(?:'m)?\s*\(?\d{1,2}\s*[fm]\b\)?", "I", s, flags=re.I)
    s = PAREN_AGE_RE.sub("", s)
    s = AGE_GENDER_RE.sub("", s)
    s = re.sub(r"\bI'?m and\b", "I", s, flags=re.I)
    s = re.sub(r"\bI\s+and\b", "I", s)
    s = re.sub(r"\bI I\b", "I", s)
    s = EMAIL_RE.sub("an email address", s)
    s = PHONE_RE.sub("a phone number", s)
    s = ADDRESS_RE.sub("their address", s)
    s = USERNAME_RE.sub("someone", s)
    s = URL_RE.sub("", s)
    s = re.sub(r"\s{2,}", " ", s)
    s = re.sub(r"\s+([,;:.!?])", r"\1", s)
    s = s.strip()
    # Ensure ending punctuation.
    if s and s[-1] not in ".!?":
        s += "."
    # Capitalize first alpha.
    for i, ch in enumerate(s):
        if ch.isalpha():
            s = s[:i] + ch.upper() + s[i + 1 :]
            break
    return s


def anonymize_names(text: str, rng: random.Random) -> tuple[str, dict[str, str]]:
    mapping: dict[str, str] = {}
    used_targets: set[str] = set()

    def pick(pool: list[str], original: str) -> str:
        key = original.lower()
        if key in mapping:
            return mapping[key]
        choices = [n for n in pool if n.lower() not in used_targets and n.lower() != key]
        if not choices:
            choices = list(pool)
        name = rng.choice(choices)
        mapping[key] = name
        used_targets.add(name.lower())
        return name

    # Pet names often appear as "our dog Lucy" / "my cat Sunju" / "Sunju is a ... cat".
    pet_pat = re.compile(
        r"\b((?:my|our|the)\s+(?:dog|cat|puppy|kitten|pet))\s+([A-Z][A-Za-z]{1,12})\b"
    )
    pet_is_pat = re.compile(
        r"\b([A-Z][A-Za-z]{1,12})(\s+is a\b.{0,40}\b(?:dog|cat|puppy|kitten|pet))\b"
    )

    def repl_pet(m: re.Match) -> str:
        return m.group(1) + " " + pick(PET_NAMES, m.group(2))

    def repl_pet_is(m: re.Match) -> str:
        return pick(PET_NAMES, m.group(1)) + m.group(2)

    text = pet_pat.sub(repl_pet, text)
    text = pet_is_pat.sub(repl_pet_is, text)

    def maybe_name(token: str) -> str | None:
        raw = token.strip(".,!?;:\"'()[]")
        if not raw or not raw[0].isupper() or not raw.isalpha():
            return None
        low = raw.lower()
        if low in NAME_STOPWORDS or len(raw) < 3:
            return None
        if low in COMMON_FIRST_NAMES:
            return raw
        return None

    words = text.split(" ")
    out = []
    for i, w in enumerate(words):
        prefix = ""
        suffix = ""
        core = w
        while core and core[0] in "\"'(":
            prefix += core[0]
            core = core[1:]
        while core and core[-1] in "\"'),.!;:?":
            suffix = core[-1] + suffix
            core = core[:-1]
        # Do not replace sentence-initial words unless they are known names
        # already in the mapping or clearly a name after a cue.
        prev_raw = words[i - 1] if i else ""
        prev = prev_raw.lower().strip(".,!?\"')")
        # Only treat "named X" as a cue when it is in the same sentence.
        same_sentence = bool(i) and not prev_raw.endswith((".", "!", "?"))
        cue = same_sentence and prev in {
            "named", "called", "name", "meet",
            "friend", "sister", "brother", "cousin", "uncle", "aunt",
            "neighbor", "boss", "coworker", "colleague",
            "mr", "mrs", "ms", "dr",
        }
        if core.lower() in NAME_STOPWORDS:
            known = False
            cued_unknown = False
        else:
            known = maybe_name(core) is not None
            cued_unknown = (
                cue
                and core[:1].isupper()
                and core.isalpha()
                and len(core) >= 3
            )
        if known or cued_unknown or core.lower() in mapping:
            starts_sentence = (i == 0) or (words[i - 1].endswith((".", "!", "?")))
            if starts_sentence and core.lower() not in mapping and not cue and not known:
                pass
            else:
                core = pick(REPLACEMENT_NAMES, core)
        out.append(prefix + core + suffix)
    return " ".join(out), mapping


def clean_title(title: str) -> str:
    t = clean_whitespace(title or "")
    t = re.sub(r"^\s*(AITAH?|WIBTAH?|TIFU)\s*[:\-–,]?\s*", "", t, flags=re.I)
    t = re.sub(r"^\s*(by|when|after|for)\s+", "", t, flags=re.I)
    t = t.strip(" .")
    return t


def _shorten_clause(text: str, max_words: int = 12, max_chars: int = 78) -> str:
    text = text.strip(" .?!,")
    # Prefer cutting at a natural comma / "when" / "after" / "because".
    words = text.split()
    if len(words) <= max_words and len(text) <= max_chars:
        return text
    cut = " ".join(words[:max_words])
    m = re.search(r"(.+?)(?:,\s+|\s+(?:when|after|because|and)\s+)", text, re.I)
    if m and 28 <= len(m.group(1)) <= max_chars:
        cut = m.group(1)
    if len(cut) > max_chars:
        cut = cut[:max_chars].rsplit(" ", 1)[0]
    return cut.strip(" ,")


def make_hook(post: Post) -> str:
    sub = (post.subreddit or "").lower()
    title = post.title or ""
    rest = clean_title(title)
    rest = expand_abbreviations(rest)
    rest = PAREN_AGE_RE.sub("", rest)
    rest = _shorten_clause(rest)
    rest = rest.strip(" .?!,")
    if rest.count('"') % 2 == 1:
        rest += '"'
    rest = rest.strip()
    low = title.lower()
    gerundish = re.match(
        r"^(if|for|when|because|after|by|not|asking|telling|refusing|kicking|"
        r"leaving|letting|taking|giving|buying|keeping|calling|cutting|"
        r"blocking|snapping|adopting|allowing)\b",
        rest,
        re.I,
    )
    if sub in {"amitheasshole"} or re.match(r"^\s*(aita|aitah|wibta)", low):
        if rest and gerundish:
            if re.match(r"^(if|for|when|because|after|by)\b", rest, re.I):
                core = rest[0].lower() + rest[1:]
                return f"They said I was the villain {core}."
            core = rest[0].lower() + rest[1:]
            return f"They said I was the villain for {core}."
        if rest:
            # Title is already a short sentence ("Friend always wants...").
            clause = rest[0].upper() + rest[1:]
            if not clause.lower().startswith("my ") and re.match(r"^(friend|sister|brother|roommate|neighbor|boss|coworker)\b", clause, re.I):
                clause = "My " + clause[0].lower() + clause[1:]
            return clause if clause.endswith((".", "!", "?")) else clause + "."
        return "Everyone said I was the villain for this."
    if sub == "tifu" or low.startswith("tifu"):
        if rest:
            core = rest[0].upper() + rest[1:]
            return f"I messed up so badly. {core}."
        return "I messed up so badly I still cannot believe it."
    if sub == "pettyrevenge":
        if rest:
            core = rest[0].upper() + rest[1:]
            return f"They thought they could get away with it. {core}."
        return "They thought I would not do anything. They were wrong."
    if sub == "maliciouscompliance":
        return "They told me to follow the rules. So I did. Exactly."
    if sub == "trueoffmychest":
        return "I have to get this off my chest."
    if rest:
        return rest[0].upper() + rest[1:] + "."
    return "You are not going to believe what happened."


def score_sentence(s: str, index: int, total: int) -> float:
    score = 1.0
    words = len(s.split())
    if words < 5:
        score -= 0.8
    if words > 45:
        score -= 0.4
    if index <= 2:
        score += 1.4
    if index >= total - 2:
        score += 1.6
    if CONFLICT_WORDS.search(s):
        score += 1.5
    if CLOSING_WORDS.search(s):
        score += 0.8
    if SKIP_SENTENCE_RE.search(s):
        score -= 3.0
    # Prefer concrete action over soft hedging.
    if re.search(r"\b(i think|maybe|kind of|sort of|i guess)\b", s, re.I):
        score -= 0.2
    return score


def condense(
    body: str,
    updates: list[str],
    tldrs: list[str],
    hook: str,
    target_words: int,
) -> str:
    # Drop parenthetical asides and stretched typography before splitting.
    body = re.sub(r"\([^)]{0,120}\)", "", body)
    body = re.sub(r"(.)\1{3,}", r"\1\1", body)
    body = re.sub(r"^(hi,?\s*(so,?\s*)?)", "", body.strip(), flags=re.I)
    sents = [normalize_sentence(s) for s in sentences(body)]
    sents = [s for s in sents if s and not SKIP_SENTENCE_RE.search(s)]
    hook_core = re.sub(r"\W+", " ", hook.lower()).strip()
    filtered = []
    for s in sents:
        core = re.sub(r"\W+", " ", s.lower()).strip()
        if hook_core and (core in hook_core or hook_core in core):
            continue
        # Drop trailing "AITA?" / "am I the asshole?" questions; closer covers this.
        if re.match(r"^(so,?\s*)?(aita|aitah|wibta|was i (the )?wrong|am i the asshole)\b", s, re.I):
            continue
        if len(s.split()) < 4:
            continue
        filtered.append(s)
    sents = filtered

    extra = []
    for u in updates:
        extra.extend(normalize_sentence(x) for x in sentences(u))
    extra = [s for s in extra if s and not SKIP_SENTENCE_RE.search(s) and len(s.split()) >= 5][:2]

    if not sents:
        sents = [normalize_sentence(t) for t in tldrs if t]

    if not sents:
        return ""

    # Keep narrative order: opening, then middle in sequence, then payoff.
    hook_words = len(hook.split())
    budget = max(target_words - hook_words - 8, 40)

    opening = sents[:2]
    ending = sents[-2:] if len(sents) > 3 else sents[-1:]
    # Avoid duplicating opening in ending for short lists.
    mid_start = len(opening)
    mid_end = len(sents) - len(ending)
    middle = sents[mid_start:max(mid_start, mid_end)]

    chosen = list(opening)
    words = sum(len(x.split()) for x in chosen)

    # Reserve room for the ending.
    ending_words = sum(len(x.split()) for x in ending)
    room = budget - ending_words
    for s in middle:
        w = len(s.split())
        if words + w <= room:
            chosen.append(s)
            words += w
        # otherwise skip; never cut a sentence in half

    for s in ending:
        if s not in chosen:
            chosen.append(s)
            words += len(s.split())

    for s in extra:
        if words + len(s.split()) <= budget + 10 and s not in chosen:
            chosen.append(s)
            words += len(s.split())

    # If still short, pull more leftover sentences in original order.
    if words < config.MIN_WORDS - hook_words:
        leftovers = [s for s in sents if s not in chosen]
        for s in leftovers:
            chosen.insert(max(len(chosen) - len(ending), 1), s)
            words += len(s.split())
            if words >= config.MIN_WORDS - hook_words:
                break

    # Hard trim from the middle if too long.
    while words > budget + 12 and len(chosen) > 4:
        # Remove the sentence just before the ending.
        idx = len(chosen) - len(ending) - 1
        if idx <= 1:
            break
        words -= len(chosen[idx].split())
        del chosen[idx]

    return " ".join(chosen).strip()


def add_ending(text: str, subreddit: str) -> str:
    # Drop a trailing verdict question so the closer can land cleanly.
    sents = sentences(text)
    if sents and re.match(
        r"^(so,?[ ]*)?(aita|aitah|wibta|was i (the )?wrong|am i the asshole|would i be)\b",
        sents[-1],
        re.I,
    ):
        sents = sents[:-1]
        text = " ".join(sents)
    low = text.lower()
    if re.search(r"(don't regret|do not regret|would do it again|no regrets)$", low):
        return text
    last = sentences(text)[-1] if text else ""
    if CLOSING_WORDS.search(last) and not last.endswith("?"):
        return text
    sub = (subreddit or "").lower()
    # Stable per-story pick so reruns stay consistent.
    seed = sum(ord(ch) for ch in text[:80]) % 3
    if sub in {"amitheasshole"}:
        closer = [
            "And I would do it again.",
            "I am standing by that.",
            "That is my final decision.",
        ][seed]
    elif sub == "pettyrevenge":
        closer = "I slept just fine after that."
    elif sub == "maliciouscompliance":
        closer = "They asked for it, and they got it."
    elif sub == "tifu":
        closer = "I will not be repeating that anytime soon."
    else:
        closer = "And that is where I stand."
    if closer.lower() in low:
        return text
    return (text.rstrip() + " " + closer).strip()


def _try_llm(post: Post, hook: str, cleaned_body: str) -> str | None:
    """Optional path if an API key appears later. Returns None on any failure."""
    system = (
        "Rewrite the story into an original 120-150 word narration for a YouTube "
        "Short. Start with the given hook. Change names and identifying details. "
        "Do not mention Reddit, upvotes, or AITA. Tight, spoken English. "
        "End with a satisfying closer. Return only the narration."
    )
    user = f"HOOK: {hook}\n\nSTORY:\n{cleaned_body[:4000]}"
    openai_key = os.environ.get("OPENAI_API_KEY")
    anthropic_key = os.environ.get("ANTHROPIC_API_KEY")
    try:
        if openai_key:
            import json as _json
            import urllib.request

            payload = _json.dumps(
                {
                    "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                    "temperature": 0.7,
                    "max_tokens": 400,
                }
            ).encode()
            req = urllib.request.Request(
                "https://api.openai.com/v1/chat/completions",
                data=payload,
                headers={
                    "Authorization": f"Bearer {openai_key}",
                    "Content-Type": "application/json",
                },
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = _json.loads(resp.read().decode())
            text = data["choices"][0]["message"]["content"].strip()
            return text or None
        if anthropic_key:
            import json as _json
            import urllib.request

            payload = _json.dumps(
                {
                    "model": os.environ.get("ANTHROPIC_MODEL", "claude-haiku-4-5"),
                    "max_tokens": 400,
                    "system": system,
                    "messages": [{"role": "user", "content": user}],
                }
            ).encode()
            req = urllib.request.Request(
                "https://api.anthropic.com/v1/messages",
                data=payload,
                headers={
                    "x-api-key": anthropic_key,
                    "anthropic-version": "2023-06-01",
                    "Content-Type": "application/json",
                },
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = _json.loads(resp.read().decode())
            text = "".join(b.get("text", "") for b in data.get("content", [])).strip()
            return text or None
    except Exception as exc:
        print(f"  [script] LLM rewrite skipped: {exc}")
    return None


def rewrite_story(post: Post) -> Script:
    rng = _rng_for(post.short_id)
    raw = clean_whitespace(post.selftext)
    raw = strip_meta(raw)
    body, tldrs, updates = split_tldr_and_updates(raw)
    body = expand_abbreviations(body)
    hook = make_hook(post)
    hook = normalize_sentence(hook)
    hook = re.sub(r'\."\.', '."', hook)
    hook = re.sub(r'\s+"\.', '."', hook)

    method = "deterministic-condense"
    llm_text = _try_llm(post, hook, body)
    if llm_text:
        text = clean_whitespace(llm_text)
        method = "llm"
        mapping: dict[str, str] = {}
    else:
        condensed = condense(body, updates, tldrs, hook, config.TARGET_WORDS)
        condensed, mapping = anonymize_names(condensed, rng)
        hook, hook_map = anonymize_names(hook, rng)
        mapping.update(hook_map)
        text = hook + " " + condensed
        text = add_ending(text, post.subreddit)

    text = re.sub(r"\s+", " ", text).strip()
    words = text.split()
    if len(words) > config.MAX_WORDS:
        # Keep complete sentences up to the cap, then the closer if it was cut.
        kept = []
        count = 0
        for s in sentences(text):
            w = len(s.split())
            if kept and count + w > config.MAX_WORDS:
                break
            kept.append(s)
            count += w
        text = " ".join(kept)
        if text[-1] not in ".!?":
            text += "."
    return Script(
        text=text,
        hook=hook,
        word_count=len(text.split()),
        method=method,
        anonymized_names=mapping,
        source_post_id=post.id,
        source_subreddit=post.subreddit,
    )
