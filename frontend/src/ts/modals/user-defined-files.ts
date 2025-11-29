import * as CustomText from "../test/custom-text";
import * as ManualRestart from "../test/manual-restart-tracker";
import * as TestLogic from "../test/test-logic";
import Config, * as UpdateConfig from "../config";
import * as Notifications from "../elements/notifications";
import AnimatedModal, { ShowOptions } from "../utils/animated-modal";
import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";
import { z } from "zod";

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
};

const state: State = {
  selectedFile: null,
  files: {},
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

    // Extract language from file extension
    const ext = file.name.split(".").pop()?.toLowerCase();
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

    const language =
      ext !== undefined && ext !== "" ? languageMap[ext] : undefined;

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

  // Convert file content to words (split by whitespace)
  const words = file.content
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  if (words.length === 0) {
    Notifications.add("File is empty", 0);
    return;
  }

  // Set custom text with the file content
  CustomText.setText(words);
  CustomText.setMode("repeat");
  CustomText.setLimitMode("word");
  CustomText.setLimitValue(words.length);
  CustomText.setPipeDelimiter(false);

  // Mark that we're using user-defined mode
  localStorage.setItem("userDefinedModeActive", "true");
  localStorage.setItem("userDefinedFileName", state.selectedFile);

  ManualRestart.set();
  if (Config.mode !== "custom") UpdateConfig.setMode("custom");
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
