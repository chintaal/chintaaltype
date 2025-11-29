import * as CustomText from "../test/custom-text";
import * as ManualRestart from "../test/manual-restart-tracker";
import * as TestLogic from "../test/test-logic";
import Config, * as UpdateConfig from "../config";
import * as Notifications from "../elements/notifications";
import AnimatedModal, { ShowOptions } from "../utils/animated-modal";
import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";
import { z } from "zod";
import type { Language } from "@monkeytype/schemas/languages";

const popup = "#userDefinedFilesModal .modal";

// Schema for user-defined code files
const UserDefinedFileSchema = z.object({
  name: z.string(),
  content: z.string(),
  language: z.string().optional(),
  uploadedAt: z.number(),
});

const UserDefinedFilesSchema = z.record(z.string(), UserDefinedFileSchema);
type UserDefinedFiles = z.infer<typeof UserDefinedFilesSchema>;
type UserDefinedFile = z.infer<typeof UserDefinedFileSchema>;

// LocalStorage handler
const userDefinedFilesLS = new LocalStorageWithSchema({
  key: "userDefinedFiles",
  schema: UserDefinedFilesSchema,
  fallback: {},
});

type State = {
  selectedFile: string | null;
  files: UserDefinedFiles;
  isCreating: boolean;
};

const state: State = {
  selectedFile: null,
  files: {},
  isCreating: false,
};

// Storage functions
export function getUserDefinedFiles(): UserDefinedFiles {
  return userDefinedFilesLS.get();
}

export function saveUserDefinedFile(
  name: string,
  content: string,
  language?: string,
): boolean {
  const files = userDefinedFilesLS.get();
  files[name] = {
    name,
    content,
    language,
    uploadedAt: Date.now(),
  };
  const success = userDefinedFilesLS.set(files);
  if (success) {
    state.files = files;
  }
  return success;
}

export function deleteUserDefinedFile(name: string): boolean {
  const files = userDefinedFilesLS.get();
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  delete files[name];
  const success = userDefinedFilesLS.set(files);
  if (success) {
    state.files = files;
  }
  return success;
}

export function getUserDefinedFile(name: string): UserDefinedFile | undefined {
  const files = userDefinedFilesLS.get();
  return files[name];
}

function updateFilesList(): void {
  const $filesList = $(`${popup} .filesList`);
  $filesList.empty();

  const files = Object.values(state.files);

  if (files.length === 0) {
    $filesList.html(
      '<div class="noFiles">No code files uploaded yet. Upload a file to get started!</div>',
    );
    return;
  }

  files
    .sort((a, b) => b.uploadedAt - a.uploadedAt)
    .forEach((file) => {
      const date = new Date(file.uploadedAt).toLocaleDateString();
      const isSelected = state.selectedFile === file.name;

      $filesList.append(`
      <div class="fileItem ${isSelected ? "selected" : ""}" data-file="${file.name}">
        <div class="fileInfo">
          <div class="fileName">${file.name}</div>
          <div class="fileMeta">
            <span class="fileDate">${date}</span>
            ${file.language !== undefined && file.language !== "" ? `<span class="fileLang">${file.language}</span>` : ""}
          </div>
        </div>
        <div class="fileActions">
          <button class="textButton selectFile" data-file="${file.name}">
            <i class="fas fa-fw fa-check"></i>
          </button>
          <button class="textButton deleteFile" data-file="${file.name}">
            <i class="fas fa-fw fa-trash"></i>
          </button>
        </div>
      </div>
    `);
    });
}

function updateUI(): void {
  state.files = getUserDefinedFiles();
  updateFilesList();

  // Toggle create section visibility
  if (state.isCreating) {
    $(`${popup} .createSection`).removeClass("hidden");
    $(`${popup} .filesSection`).addClass("hidden");
  } else {
    $(`${popup} .createSection`).addClass("hidden");
    $(`${popup} .filesSection`).removeClass("hidden");
  }

  if (state.selectedFile !== null && state.selectedFile !== "") {
    $(`${popup} .applyButton`).removeClass("disabled");
  } else {
    $(`${popup} .applyButton`).addClass("disabled");
  }
}

async function beforeAnimation(): Promise<void> {
  updateUI();
}

function hide(): void {
  void modal.hide();
}

function handleFileSelect(fileName: string): void {
  state.selectedFile = fileName;
  updateUI();
}

function handleFileDelete(fileName: string): void {
  const success = deleteUserDefinedFile(fileName);
  if (success) {
    if (state.selectedFile === fileName) {
      state.selectedFile = null;
    }
    Notifications.add(`Deleted file: ${fileName}`, 1);
    updateUI();
  } else {
    Notifications.add(`Failed to delete file: ${fileName}`, -1);
  }
}

function getLanguageFromExtension(filename: string): string | undefined {
  const ext = filename.split(".").pop()?.toLowerCase();
  const languageMap: Record<string, string> = {
    js: "JavaScript",
    ts: "TypeScript",
    py: "Python",
    java: "Java",
    cpp: "C++",
    c: "C",
    cs: "C#",
    go: "Go",
    rs: "Rust",
    rb: "Ruby",
    php: "PHP",
    swift: "Swift",
    kt: "Kotlin",
    html: "HTML",
    css: "CSS",
    sql: "SQL",
  };
  return ext !== undefined && ext !== "" ? languageMap[ext] : undefined;
}

// Map language display names to monkeytype code language identifiers
function getLanguageCodeSuffix(language: string | undefined): Language | null {
  if (language === undefined || language === "") return null;

  const codeLanguageMap: Record<string, Language> = {
    JavaScript: "code_javascript",
    TypeScript: "code_typescript",
    Python: "code_python",
    Java: "code_java",
    "C++": "code_c++",
    C: "code_c",
    "C#": "code_csharp",
    Go: "code_go",
    Rust: "code_rust",
    Ruby: "code_ruby",
    PHP: "code_php",
    Swift: "code_swift",
    Kotlin: "code_kotlin",
    HTML: "code_html",
    CSS: "code_css",
    SQL: "code_sql",
  };

  return codeLanguageMap[language] ?? "code_python";
}

// Detect indentation type and size in code
function detectIndentation(content: string): {
  type: "spaces" | "tabs";
  size: number;
} {
  const lines = content.split("\n");
  const spaceCounts: number[] = [];
  let tabCount = 0;

  for (const line of lines) {
    // Count leading tabs
    const tabMatch = line.match(/^\t+/);
    if (tabMatch !== null && tabMatch !== undefined) {
      tabCount++;
      continue;
    }

    // Count leading spaces
    const spaceMatch = line.match(/^( +)/);
    if (
      spaceMatch !== null &&
      spaceMatch !== undefined &&
      spaceMatch[1] !== undefined
    ) {
      const count = spaceMatch[1].length;
      if (count > 0) {
        spaceCounts.push(count);
      }
    }
  }

  // Determine if tabs or spaces are more common
  if (tabCount > spaceCounts.length) {
    return { type: "tabs", size: 1 };
  }

  // Find most common space count (likely the indent size)
  if (spaceCounts.length > 0) {
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    let indentSize = spaceCounts[0] ?? 2;
    for (let i = 1; i < spaceCounts.length; i++) {
      indentSize = gcd(indentSize, spaceCounts[i] ?? 2);
    }
    return { type: "spaces", size: Math.max(indentSize, 2) };
  }

  // Default to 2 spaces
  return { type: "spaces", size: 2 };
}

// Normalize indentation to use consistent tabs
function normalizeIndentation(content: string): string {
  const { type, size } = detectIndentation(content);

  if (type === "tabs") {
    // Already using tabs, just return as-is
    return content;
  }

  // Convert spaces to tabs
  const lines = content.split("\n");
  const normalizedLines = lines.map((line) => {
    const match = line.match(/^( +)/);
    if (match !== null && match !== undefined && match[1] !== undefined) {
      const spaceCount = match[1].length;
      const tabCount = Math.floor(spaceCount / size);
      const remainingSpaces = spaceCount % size;
      return (
        "\t".repeat(tabCount) +
        " ".repeat(remainingSpaces) +
        line.slice(spaceCount)
      );
    }
    return line;
  });

  return normalizedLines.join("\n");
}

function handleFileUpload(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];

  if (!file) return;

  // Check file size (max 5MB)
  if (file.size > 5 * 1024 * 1024) {
    Notifications.add("File is too large. Maximum size is 5MB", 0);
    input.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = (e): void => {
    const content = e.target?.result as string;

    if (!content) {
      Notifications.add("Failed to read file", -1);
      return;
    }

    const language = getLanguageFromExtension(file.name);

    const success = saveUserDefinedFile(file.name, content, language);

    if (success) {
      Notifications.add(`Uploaded file: ${file.name}`, 1);
      state.selectedFile = file.name;
      updateUI();
    } else {
      Notifications.add(`Failed to upload file: ${file.name}`, -1);
    }

    input.value = "";
  };

  reader.onerror = (): void => {
    Notifications.add("Failed to read file", -1);
    input.value = "";
  };

  reader.readAsText(file);
}

function showCreateForm(): void {
  state.isCreating = true;
  // Clear form
  $(`${popup} .fileName`).val("");
  $(`${popup} .languageSelect`).val("");
  $(`${popup} .fileContent`).val("");
  updateUI();
}

function cancelCreate(): void {
  state.isCreating = false;
  updateUI();
}

function handleCreateFile(): void {
  const fileName = ($(`${popup} .fileName`).val() as string)?.trim();
  const content = ($(`${popup} .fileContent`).val() as string)?.trim();
  const selectedLanguage = $(`${popup} .languageSelect`).val() as string;

  // Validate inputs
  if (fileName === undefined || fileName === "") {
    Notifications.add("Please enter a file name", 0);
    return;
  }

  if (content === undefined || content === "") {
    Notifications.add("Please enter some content", 0);
    return;
  }

  // Check if file already exists
  if (state.files[fileName] !== undefined) {
    Notifications.add(`A file named "${fileName}" already exists`, 0);
    return;
  }

  // Determine language (use selected or auto-detect from extension)
  const language =
    selectedLanguage !== undefined && selectedLanguage !== ""
      ? selectedLanguage
      : getLanguageFromExtension(fileName);

  // Save the file
  const success = saveUserDefinedFile(fileName, content, language);

  if (success) {
    Notifications.add(`Created file: ${fileName}`, 1);
    state.selectedFile = fileName;
    state.isCreating = false;
    updateUI();
  } else {
    Notifications.add(`Failed to create file: ${fileName}`, -1);
  }
}

function apply(): void {
  if (state.selectedFile === null || state.selectedFile === "") {
    Notifications.add("Please select a file", 0);
    return;
  }

  const file = getUserDefinedFile(state.selectedFile);
  if (!file) {
    Notifications.add("File not found", -1);
    return;
  }

  // Normalize indentation (convert spaces to tabs)
  const normalizedContent = normalizeIndentation(file.content);

  // Split into lines and process each line
  const lines = normalizedContent.split("\n");
  const allWords: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line === undefined || line.trim().length === 0) {
      // Empty lines: just add a newline
      if (i < lines.length - 1) {
        allWords.push("\n");
      }
      continue;
    }

    // Process line character by character to build words with tabs attached
    let currentWord = "";

    for (const char of line) {
      if (char === "\t") {
        // If we have a word built up, push it first
        if (currentWord.length > 0) {
          allWords.push(currentWord);
          currentWord = "";
        }
        // Tab becomes its own word
        allWords.push("\t");
      } else if (char === " ") {
        // Space ends current word
        if (currentWord.length > 0) {
          allWords.push(currentWord);
          currentWord = "";
        }
      } else {
        // Regular character: add to current word
        currentWord += char;
      }
    }

    // Push any remaining word
    if (currentWord.length > 0) {
      allWords.push(currentWord);
    }

    // Add newline at end of line (except last line)
    if (i < lines.length - 1) {
      allWords.push("\n");
    }
  }

  if (allWords.length === 0) {
    Notifications.add("File is empty or contains only blank lines", 0);
    return;
  }

  // Determine language for code mode
  const languageSuffix = getLanguageCodeSuffix(file.language);

  // Set custom text with proper formatting
  CustomText.setText(allWords);
  CustomText.setMode("repeat");
  CustomText.setLimitMode("word");
  CustomText.setLimitValue(allWords.length);
  CustomText.setPipeDelimiter(false);

  // Mark that we're using user-defined mode
  localStorage.setItem("userDefinedModeActive", "true");
  localStorage.setItem("userDefinedFileName", state.selectedFile);

  // Enable showAllLines BEFORE switching mode and restarting
  UpdateConfig.setShowAllLines(true, true);

  ManualRestart.set();
  if (Config.mode !== "custom") UpdateConfig.setMode("custom");

  // Switch to appropriate code language if we detected one
  if (languageSuffix !== null && languageSuffix !== undefined) {
    void UpdateConfig.setLanguage(languageSuffix);
  }

  TestLogic.restart();
  hide();
}

async function setup(modalEl: HTMLElement): Promise<void> {
  modalEl
    .querySelector(`${popup} .uploadButton`)
    ?.addEventListener("click", () => {
      const fileInput = modalEl.querySelector(
        `${popup} input[type="file"]`,
      ) as HTMLInputElement;
      fileInput?.click();
    });

  modalEl
    .querySelector(`${popup} input[type="file"]`)
    ?.addEventListener("change", handleFileUpload);

  modalEl
    .querySelector(`${popup} .createButton`)
    ?.addEventListener("click", showCreateForm);

  modalEl
    .querySelector(`${popup} .saveFileButton`)
    ?.addEventListener("click", handleCreateFile);

  modalEl
    .querySelector(`${popup} .cancelCreateButton`)
    ?.addEventListener("click", cancelCreate);

  modalEl.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const button = target.closest("button");

    if (!button) return;

    if (button.classList.contains("selectFile")) {
      const fileName = button.getAttribute("data-file");
      if (fileName !== null && fileName !== "") handleFileSelect(fileName);
    } else if (button.classList.contains("deleteFile")) {
      const fileName = button.getAttribute("data-file");
      if (fileName !== null && fileName !== "") handleFileDelete(fileName);
    } else if (button.classList.contains("applyButton")) {
      apply();
    }
  });
}

export function show(showOptions?: ShowOptions): void {
  void modal.show({
    ...showOptions,
    beforeAnimation: async (modalEl): Promise<void> => {
      await beforeAnimation();
      await showOptions?.beforeAnimation?.(modalEl, undefined);
    },
  });
}

const modal = new AnimatedModal({
  dialogId: "userDefinedFilesModal",
  setup,
  customEscapeHandler: async (): Promise<void> => {
    hide();
  },
  customWrapperClickHandler: async (): Promise<void> => {
    hide();
  },
  showOptionsWhenInChain: {
    beforeAnimation: async (): Promise<void> => {
      await beforeAnimation();
    },
  },
});
