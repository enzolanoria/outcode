"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Editor, { loader, type OnMount } from "@monaco-editor/react";
import type * as MonacoTypes from "monaco-editor";
// Import only the Monaco editor API, core editor interactions, and Outcode's 3 supported languages
// (avoiding the ~6.5 MB TypeScript compiler and ~80 unused language grammars from the barrel export).
import * as monacoApi from "monaco-editor/editor/editor.api.js";
import "monaco-editor/editor/browser/coreCommands.js";
import "monaco-editor/editor/browser/widget/codeEditor/codeEditorWidget.js";
import "monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching.js";
import "monaco-editor/editor/contrib/clipboard/browser/clipboard.js";
import "monaco-editor/editor/contrib/comment/browser/comment.js";
import "monaco-editor/editor/contrib/contextmenu/browser/contextmenu.js";
import "monaco-editor/editor/contrib/cursorUndo/browser/cursorUndo.js";
import "monaco-editor/editor/contrib/find/browser/findController.js";
import "monaco-editor/editor/contrib/folding/browser/folding.js";
import "monaco-editor/editor/contrib/indentation/browser/indentation.js";
import "monaco-editor/editor/contrib/lineSelection/browser/lineSelection.js";
import "monaco-editor/editor/contrib/linesOperations/browser/linesOperations.js";
import "monaco-editor/editor/contrib/multicursor/browser/multicursor.js";
import "monaco-editor/editor/contrib/snippet/browser/snippetController2.js";
import "monaco-editor/editor/contrib/suggest/browser/suggestController.js";
import "monaco-editor/editor/contrib/toggleTabFocusMode/browser/toggleTabFocusMode.js";
import "monaco-editor/editor/contrib/wordHighlighter/browser/wordHighlighter.js";
import "monaco-editor/editor/contrib/wordOperations/browser/wordOperations.js";
import "monaco-editor/editor/contrib/wordPartOperations/browser/wordPartOperations.js";
import "monaco-editor/languages/definitions/python/register.js";
import "monaco-editor/languages/definitions/cpp/register.js";
import "monaco-editor/languages/definitions/javascript/register.js";
import { LANGUAGE_EXECUTION_SPECS, type ExecutionLanguage } from "@/config/execution";
import type { EditorDiagnostic } from "@/lib/execution/diagnostics";
import type { EditorPreferences } from "@/lib/execution/workbench-state";

type MonacoInstance = typeof MonacoTypes;
const monaco = monacoApi as unknown as MonacoInstance;

let monacoConfigured = false;

function configureLocalMonaco() {
  if (monacoConfigured || typeof window === "undefined") return;
  monacoConfigured = true;

  // Serve Monaco's real local base editor worker via Turbopack asset bundling
  // (with an inline fallback if module workers are blocked) for clean text/word-completion ops.
  const win = window as Window & {
    MonacoEnvironment?: { getWorker?: (moduleId: string, label: string) => Worker };
  };
  if (!win.MonacoEnvironment) {
    let fallbackWorkerUrl: string | null = null;
    win.MonacoEnvironment = {
      getWorker() {
        try {
          return new Worker(new URL("monaco-editor/editor/editor.worker.js", import.meta.url), {
            type: "module",
          });
        } catch {
          if (!fallbackWorkerUrl) {
            const blob = new Blob(["self.onmessage = function() {};"], {
              type: "application/javascript",
            });
            fallbackWorkerUrl = URL.createObjectURL(blob);
          }
          return new Worker(fallbackWorkerUrl);
        }
      },
    };
  }

  loader.config({ monaco });
}

let themesAndProvidersRegistered = false;

function registerCherryThemesAndCompletions(monacoApi: MonacoInstance) {
  if (themesAndProvidersRegistered) return;
  themesAndProvidersRegistered = true;

  monacoApi.editor.defineTheme("cherry-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "9B7584", fontStyle: "italic" },
      { token: "keyword", foreground: "FF5277", fontStyle: "bold" },
      { token: "string", foreground: "87E3BA" },
      { token: "number", foreground: "FFC08A" },
      { token: "type", foreground: "98CFEE" },
      { token: "identifier", foreground: "FCE8E5" },
      { token: "delimiter", foreground: "C29BA9" },
    ],
    colors: {
      "editor.background": "#170B12",
      "editor.foreground": "#FCE8E5",
      "editorLineNumber.foreground": "#8B6574",
      "editorLineNumber.activeForeground": "#FCE8E5",
      "editorCursor.foreground": "#FF5277",
      "editor.selectionBackground": "#FF52773D",
      "editor.inactiveSelectionBackground": "#56304355",
      "editor.lineHighlightBackground": "#3A1D2B66",
      "editorWidget.background": "#3A1D2B",
      "editorWidget.border": "#563043",
      "editorSuggestWidget.background": "#3A1D2B",
      "editorSuggestWidget.border": "#563043",
      "editorSuggestWidget.selectedBackground": "#482437",
      "editorGutter.background": "#170B12",
      "scrollbarSlider.background": "#56304399",
      "scrollbarSlider.hoverBackground": "#C29BA988",
    },
  });

  monacoApi.editor.defineTheme("cherry-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "805266", fontStyle: "italic" },
      { token: "keyword", foreground: "C92C54", fontStyle: "bold" },
      { token: "string", foreground: "176348" },
      { token: "number", foreground: "92450F" },
      { token: "type", foreground: "235D86" },
      { token: "identifier", foreground: "351321" },
      { token: "delimiter", foreground: "805266" },
    ],
    colors: {
      "editor.background": "#F8E9ED",
      "editor.foreground": "#351321",
      "editorLineNumber.foreground": "#805266",
      "editorLineNumber.activeForeground": "#351321",
      "editorCursor.foreground": "#C92C54",
      "editor.selectionBackground": "#C92C5430",
      "editor.inactiveSelectionBackground": "#E5C5CF77",
      "editor.lineHighlightBackground": "#F5E0E499",
      "editorWidget.background": "#FFFFFF",
      "editorWidget.border": "#E5C5CF",
      "editorSuggestWidget.background": "#FFFFFF",
      "editorSuggestWidget.border": "#E5C5CF",
      "editorSuggestWidget.selectedBackground": "#F5E0E4",
      "editorGutter.background": "#F8E9ED",
      "scrollbarSlider.background": "#E5C5CFAA",
      "scrollbarSlider.hoverBackground": "#80526688",
    },
  });

  const pythonSnippets = [
    {
      label: "def",
      insertText: "def ${1:name}(${2:args}):\n    ${3:pass}",
      detail: "Function definition",
    },
    {
      label: "for",
      insertText: "for ${1:item} in ${2:iterable}:\n    ${3:pass}",
      detail: "For loop",
    },
    { label: "if", insertText: "if ${1:condition}:\n    ${2:pass}", detail: "Conditional block" },
    { label: "dict", insertText: "dict()", detail: "Dictionary" },
    { label: "deque", insertText: "from collections import deque", detail: "Double-ended queue" },
    {
      label: "stdin",
      insertText: "sys.stdin.read().split()",
      detail: "Read all tokens from stdin",
    },
  ];

  monacoApi.languages.registerCompletionItemProvider("python", {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      return {
        suggestions: pythonSnippets.map((item) => ({
          label: item.label,
          kind: monacoApi.languages.CompletionItemKind.Snippet,
          insertText: item.insertText,
          insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: item.detail,
          range,
        })),
      };
    },
  });

  const cppSnippets = [
    {
      label: "vector",
      insertText: "std::vector<${1:int}> ${2:v};",
      detail: "std::vector container",
    },
    {
      label: "unordered_map",
      insertText: "std::unordered_map<${1:long long}, ${2:int}> ${3:seen};",
      detail: "Hash map",
    },
    { label: "sort", insertText: "std::sort(${1:v}.begin(), ${1:v}.end());", detail: "Sort range" },
    {
      label: "queue",
      insertText: "std::queue<${1:std::pair<int, int>}> ${2:q};",
      detail: "BFS queue",
    },
    { label: "cout", insertText: 'std::cout << ${1:ans} << "\\n";', detail: "Print line" },
  ];

  monacoApi.languages.registerCompletionItemProvider("cpp", {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      return {
        suggestions: cppSnippets.map((item) => ({
          label: item.label,
          kind: monacoApi.languages.CompletionItemKind.Snippet,
          insertText: item.insertText,
          insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: item.detail,
          range,
        })),
      };
    },
  });

  const jsSnippets = [
    {
      label: "stdin",
      insertText: 'const tokens = fs.readFileSync(0, "utf8").trim().split(/\\s+/);',
      detail: "Read whitespace-separated stdin tokens",
    },
    {
      label: "for",
      insertText: "for (let ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n  ${3}\n}",
      detail: "Indexed for loop",
    },
    {
      label: "map",
      insertText: "const ${1:seen} = new Map();",
      detail: "Hash map",
    },
    {
      label: "sort",
      insertText: "${1:arr}.sort((a, b) => a - b);",
      detail: "Numeric ascending sort",
    },
    {
      label: "log",
      insertText: "console.log(${1:ans});",
      detail: "Print output line",
    },
  ];

  monacoApi.languages.registerCompletionItemProvider("javascript", {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      return {
        suggestions: jsSnippets.map((item) => ({
          label: item.label,
          kind: monacoApi.languages.CompletionItemKind.Snippet,
          insertText: item.insertText,
          insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: item.detail,
          range,
        })),
      };
    },
  });
}

function readDocumentTheme(): "cherry-light" | "cherry-dark" {
  if (typeof document === "undefined") return "cherry-dark";
  return document.documentElement.dataset.theme === "light" ? "cherry-light" : "cherry-dark";
}

export type MonacoRevealLocation = {
  line: number;
  column: number;
  nonce: number;
};

export type MonacoCodeEditorProps = {
  languageLabel?: string;
  language: ExecutionLanguage;
  value: string;
  preferences: EditorPreferences;
  readOnly?: boolean;
  diagnostics?: readonly EditorDiagnostic[];
  revealLocation?: MonacoRevealLocation | null;
  onChange: (nextValue: string) => void;
  onRunShortcut: () => void;
  onSubmitShortcut: () => void;
  onSaveShortcut?: () => void;
};

export default function MonacoCodeEditor({
  languageLabel,
  language,
  value,
  preferences,
  readOnly = false,
  diagnostics = [],
  revealLocation = null,
  onChange,
  onRunShortcut,
  onSubmitShortcut,
  onSaveShortcut,
}: MonacoCodeEditorProps) {
  configureLocalMonaco();

  const [theme, setTheme] = useState<"cherry-light" | "cherry-dark">(readDocumentTheme);
  const [editorReady, setEditorReady] = useState(false);
  const runRef = useRef(onRunShortcut);
  const submitRef = useRef(onSubmitShortcut);
  const saveRef = useRef(onSaveShortcut);
  const editorRef = useRef<MonacoTypes.editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    runRef.current = onRunShortcut;
  }, [onRunShortcut]);

  useEffect(() => {
    submitRef.current = onSubmitShortcut;
  }, [onSubmitShortcut]);

  useEffect(() => {
    saveRef.current = onSaveShortcut;
  }, [onSaveShortcut]);

  useEffect(() => {
    const syncTheme = () => setTheme(readDocumentTheme());
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  // Synchronize compiler/runtime diagnostics onto the active Monaco model safely.
  useEffect(() => {
    if (!editorReady) return;
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;

    const lineCount = Math.max(1, model.getLineCount());
    const markers: MonacoTypes.editor.IMarkerData[] = diagnostics.map((diag) => {
      const startLineNumber = Math.min(lineCount, Math.max(1, diag.line));
      const lineMaxCol = Math.max(1, model.getLineMaxColumn(startLineNumber));
      const startColumn = Math.min(lineMaxCol, Math.max(1, diag.column));
      const endColumn = Math.min(lineMaxCol, startColumn + 1);
      return {
        severity:
          diag.severity === "warning" ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
        message: diag.caseLabel ? `[${diag.caseLabel}] ${diag.message}` : diag.message,
        source: diag.source === "compiler" ? "Compiler" : "Runtime",
        startLineNumber,
        startColumn,
        endLineNumber: startLineNumber,
        endColumn: Math.max(endColumn, lineMaxCol),
      };
    });

    monaco.editor.setModelMarkers(model, "outcode-diagnostics", markers);

    return () => {
      if (!model.isDisposed()) {
        monaco.editor.setModelMarkers(model, "outcode-diagnostics", []);
      }
    };
  }, [diagnostics, editorReady, language]);

  // Jump cursor & center viewport when user clicks a diagnostic location.
  useEffect(() => {
    if (!editorReady || !revealLocation) return;
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;

    const lineNumber = Math.min(
      Math.max(1, model.getLineCount()),
      Math.max(1, revealLocation.line),
    );
    const maxCol = Math.max(1, model.getLineMaxColumn(lineNumber));
    const column = Math.min(maxCol, Math.max(1, revealLocation.column));
    editor.revealPositionInCenter({ lineNumber, column });
    editor.setPosition({ lineNumber, column });
    editor.focus();
  }, [editorReady, revealLocation]);

  const handleMount: OnMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    registerCherryThemesAndCompletions(monacoInstance);
    monacoInstance.editor.setTheme(readDocumentTheme());
    setEditorReady(true);

    editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.Enter, () => {
      runRef.current();
    });
    editor.addCommand(
      monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyMod.Shift | monacoInstance.KeyCode.Enter,
      () => {
        submitRef.current();
      },
    );
    editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyS, () => {
      saveRef.current?.();
    });
  };

  const handleChange = useCallback(
    (value: string | undefined) => onChange(value ?? ""),
    [onChange],
  );
  const options = useMemo<MonacoTypes.editor.IStandaloneEditorConstructionOptions>(
    () => ({
      automaticLayout: true,
      readOnly,
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", monospace',
      fontSize: preferences.fontSize,
      lineHeight: Math.round(preferences.fontSize * 1.55),
      tabSize: preferences.tabSize,
      insertSpaces: true,
      wordWrap: preferences.wordWrap,
      minimap: { enabled: preferences.minimap },
      bracketPairColorization: { enabled: true },
      autoIndent: "full",
      autoClosingBrackets: "always",
      autoClosingQuotes: "always",
      scrollBeyondLastLine: false,
      smoothScrolling: false,
      renderLineHighlight: "line",
      padding: { top: 14, bottom: 14 },
      quickSuggestions: { other: true, comments: false, strings: false },
      suggestOnTriggerCharacters: true,
      tabCompletion: "on",
      accessibilitySupport: "auto",
      ariaLabel: `${languageLabel ?? LANGUAGE_EXECUTION_SPECS[language].label} code editor`,
    }),
    [
      language,
      languageLabel,
      readOnly,
      preferences.fontSize,
      preferences.tabSize,
      preferences.wordWrap,
      preferences.minimap,
    ],
  );

  const monacoLanguage = LANGUAGE_EXECUTION_SPECS[language].monacoLanguage;

  return (
    <div className="practice-monaco-host" data-language={language}>
      <Editor
        height="100%"
        language={monacoLanguage}
        path={`inmemory://outcode/${LANGUAGE_EXECUTION_SPECS[language].sourceFileName}`}
        value={value}
        theme={theme}
        beforeMount={(monacoApi) => {
          registerCherryThemesAndCompletions(monacoApi);
        }}
        onMount={handleMount}
        onChange={handleChange}
        loading={
          <div className="practice-editor-loading" role="status">
            Loading code editor…
          </div>
        }
        options={options}
      />
    </div>
  );
}
