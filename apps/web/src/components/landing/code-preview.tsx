import { FileCode2 } from "lucide-react";
import { motion } from "motion/react";
import { matchTimeline } from "@/config/match-preview";

const buggyLine = "  std::cout << a - b;";
const returnLine = "  return 0;";
const syntaxClasses: Record<string, string> = {
  "#include": "kw",
  "<iostream>": "str",
  int: "kw",
  main: "fn",
  std: "obj",
  cin: "fn",
  cout: "fn",
  return: "kw",
  "0": "num",
  "+": "op",
  "-": "op",
  ">>": "op",
  "<<": "op",
};
const pattern = /(#include|<iostream>|int|main|std|cin|cout|return|0|<<|>>|[+-])/g;

function highlight(line: string) {
  if (line.startsWith("//")) return <span className="comment">{line}</span>;
  return line.split(pattern).map((token, i) => {
    const kind = Object.hasOwn(syntaxClasses, token) ? syntaxClasses[token] : undefined;
    return kind ? (
      <span key={i} className={kind}>
        {token}
      </span>
    ) : (
      token
    );
  });
}

export function CodePreview({ time }: { time: number }) {
  const failed = time >= matchTimeline.firstFailure && time < matchTimeline.removeOperator;
  const corrected = time >= matchTimeline.insertOperator;
  const chars = Math.max(0, Math.floor((time - matchTimeline.typingStarts) / 135));
  const sum = corrected
    ? buggyLine.replace("-", "+")
    : time >= matchTimeline.removeOperator
      ? buggyLine.replace("-", " ")
      : buggyLine;
  const lines = [
    "#include <iostream>",
    "",
    "// Print the sum of two integers",
    "int main() {",
    "  int a, b;",
    "  std::cin >> a >> b;",
    sum.slice(0, chars),
    returnLine.slice(0, Math.max(0, chars - buggyLine.length)),
    "}",
  ];
  const typing = time < matchTimeline.firstTest;
  const current = chars > buggyLine.length && typing ? 7 : 6;
  const lineClass = failed ? "current broken" : corrected ? "current corrected" : "current";
  return (
    <div className="editor">
      <div className="filebar">
        <span className="tab">
          <FileCode2 size={17} />
          main.cpp
        </span>
        <span>C++</span>
      </div>
      <code>
        {lines.map((line, index) => (
          <span key={index} className={index === current ? lineClass : ""}>
            <span className="line-number">{index + 1}</span>
            {highlight(line)}
            {index === current && typing && <i className="caret" />}
            {index === 6 && failed && (
              <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="hint">
                3 + 4 ≠ -1
              </motion.span>
            )}
          </span>
        ))}
      </code>
    </div>
  );
}
