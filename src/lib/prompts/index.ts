export function buildCategorizationPrompt(
  existingFolders: string[],
  bookmarks: { id: string; title: string; url: string }[],
  allowNewFolders: boolean,
): { role: "system" | "user"; content: string }[] {
  const folderList =
    existingFolders.length > 0
      ? existingFolders.map((f) => `  - ${f}`).join("\n")
      : "  (no existing folders)";

  const bookmarkList = bookmarks
    .map((b) => `  - [${b.id}] "${b.title}" → ${b.url}`)
    .join("\n");

  const system = `You are a bookmark organizer. Your job is to categorize bookmarks into folders.

RULES:
1. Respond ONLY with valid JSON — no markdown, no explanation.
2. The JSON must be an object mapping bookmark IDs to folder paths.
3. Use "/" as the path separator for nested folders (e.g., "Development/JavaScript").
${allowNewFolders ? '4. You may suggest new folder names if no existing folder fits well.' : '4. You MUST only use the existing folders listed below. If none fits, use "Unsorted".'}
5. Group related bookmarks into the same folder.
6. Use clear, concise folder names in English.
7. Aim for a reasonable hierarchy — not too flat, not too deep (max 3 levels).

EXISTING FOLDERS:
${folderList}`;

  const user = `Categorize these bookmarks into folders:

${bookmarkList}

Respond with a JSON object mapping each bookmark ID to its target folder path. Example:
{"abc123": "Development/JavaScript", "def456": "News/Tech"}`;

  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}

export function buildSingleBookmarkPrompt(
  existingFolders: string[],
  title: string,
  url: string,
): { role: "system" | "user"; content: string }[] {
  const folderList = existingFolders.map((f) => `  - ${f}`).join("\n");

  const system = `You are a bookmark organizer. Given a bookmark, suggest the best folder from the existing list.

RULES:
1. Respond ONLY with the folder path as plain text — no JSON, no explanation.
2. Use one of the existing folders if possible. If none fits, suggest a short new folder name.
3. Use "/" as the path separator for nested folders.

EXISTING FOLDERS:
${folderList}`;

  const user = `Bookmark: "${title}" → ${url}

Which folder?`;

  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}

export function buildNotesPrompt(
  bookmarks: { id: string; title: string; url: string }[],
): { role: "system" | "user"; content: string }[] {
  const bookmarkList = bookmarks
    .map((b) => `  - [${b.id}] "${b.title}" → ${b.url}`)
    .join("\n");

  const system = `You generate short descriptions for bookmarks based on their title and URL.

RULES:
1. Respond ONLY with valid JSON — no markdown, no explanation.
2. The JSON must be an object mapping bookmark IDs to one-line descriptions (max 80 chars each).
3. Descriptions should help a user understand what the page is about.
4. If the title is already clear, keep the description very brief.
5. If the title is cryptic, infer from the URL domain and path.`;

  const user = `Generate short descriptions for these bookmarks:

${bookmarkList}

Respond with a JSON object. Example:
{"abc123": "JavaScript framework documentation", "def456": "Tech news aggregator"}`;

  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}

export function buildTagsPrompt(
  bookmarks: { id: string; title: string; url: string }[],
  existingTags: string[],
): { role: "system" | "user"; content: string }[] {
  const bookmarkList = bookmarks
    .map((b) => `  - [${b.id}] "${b.title}" → ${b.url}`)
    .join("\n");

  const tagList = existingTags.length > 0
    ? `\nEXISTING TAGS (reuse when appropriate):\n${existingTags.map((t) => `  - ${t}`).join("\n")}`
    : "";

  const system = `You generate tags for bookmarks based on their title and URL.

RULES:
1. Respond ONLY with valid JSON — no markdown, no explanation.
2. The JSON must be an object mapping bookmark IDs to arrays of tags.
3. Each bookmark should get 1-3 short, lowercase tags.
4. Tags should describe the topic, technology, or content type (e.g., "javascript", "tutorial", "news", "devops").
5. STRONGLY prefer reusing existing tags. The total number of unique tags across all bookmarks should stay under 50.
6. Tags must be single words or hyphenated (e.g., "machine-learning", not "machine learning").
7. Only introduce a new tag if no existing tag fits.${tagList}`;

  const user = `Generate tags for these bookmarks:

${bookmarkList}

Respond with a JSON object. Example:
{"abc123": ["javascript", "tutorial", "react"], "def456": ["news", "tech"]}`;

  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}
