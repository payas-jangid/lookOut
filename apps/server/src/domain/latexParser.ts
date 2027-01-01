export type ResumeSectionKind =
  'SUMMARY' | 'EDUCATION' | 'SKILLS' | 'EXPERIENCE' | 'PROJECTS' | 'ACHIEVEMENTS' | 'OTHER';

export interface ParsedResumeSection {
  readonly heading: string;
  readonly kind: ResumeSectionKind;
  readonly text: string;
}

export interface ParsedLatexResume {
  readonly plainText: string;
  readonly sections: readonly ParsedResumeSection[];
  readonly warnings: readonly string[];
  readonly hasDocumentEnv: boolean;
}

function stripLatexComments(source: string): string {
  const lines = source.split(/\r?\n/);
  const cleanedLines: string[] = [];

  for (const line of lines) {
    let out = '';
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '%') {
        // Count preceding consecutive backslashes: odd means escaped \%
        let backslashes = 0;
        for (let j = i - 1; j >= 0 && line[j] === '\\'; j--) {
          backslashes += 1;
        }
        if (backslashes % 2 === 1) {
          out += '%';
          continue;
        }
        break;
      }
      out += ch;
    }
    cleanedLines.push(out);
  }

  return cleanedLines.join('\n');
}

function readBracedArg(
  input: string,
  startIndex: number,
): { readonly content: string; readonly endIndex: number } | null {
  let idx = startIndex;
  while (idx < input.length && /\s/.test(input[idx]!)) idx += 1;
  if (input[idx] !== '{') return null;

  let depth = 0;
  let contentStart = idx + 1;
  for (let i = idx; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) contentStart = i + 1;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return { content: input.slice(contentStart, i), endIndex: i + 1 };
      }
    }
  }
  return null;
}

function classifySectionKind(heading: string): ResumeSectionKind {
  const lower = heading.toLowerCase();
  if (/skill|technolog|stack|tool|proficienc|language/.test(lower)) return 'SKILLS';
  if (/experience|employment|internship|work history|career/.test(lower)) return 'EXPERIENCE';
  if (/project|portfolio|open[\s-]?source/.test(lower)) return 'PROJECTS';
  if (/education|academic|qualification|degree/.test(lower)) return 'EDUCATION';
  if (/summary|objective|profile|about/.test(lower)) return 'SUMMARY';
  if (/achiev|award|honor|certif|activit|leadership|hack|publication|competition/.test(lower)) {
    return 'ACHIEVEMENTS';
  }
  return 'OTHER';
}

function replaceCommandWithArg(
  input: string,
  commandPattern: RegExp,
  transform: (args: string[]) => string,
  argCount = 1,
): string {
  let result = '';
  let cursor = 0;

  commandPattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = commandPattern.exec(input)) !== null) {
    result += input.slice(cursor, match.index);
    let pos = match.index + match[0].length;

    // Skip optional bracket arg like \command[opt]{arg}
    while (pos < input.length && /\s/.test(input[pos]!)) pos += 1;
    if (input[pos] === '[') {
      const closeBracket = input.indexOf(']', pos + 1);
      if (closeBracket !== -1) pos = closeBracket + 1;
    }

    const args: string[] = [];
    let ok = true;
    for (let k = 0; k < argCount; k++) {
      const parsed = readBracedArg(input, pos);
      if (!parsed) {
        ok = false;
        break;
      }
      args.push(parsed.content);
      pos = parsed.endIndex;
    }

    if (ok) {
      result += transform(args);
      cursor = pos;
      commandPattern.lastIndex = pos;
    } else {
      result += match[0];
      cursor = match.index + match[0].length;
    }
  }

  result += input.slice(cursor);
  return result;
}

function cleanLatexFragment(raw: string): string {
  let text = raw;

  // Preserve C++ / C# macro idioms & LaTeX logos
  text = text.replace(/C\s*\+\s*\+/g, 'C++');
  text = text.replace(/\\(?:LaTeX|TeX|XeLaTeX)\b/g, 'LaTeX');

  // Unwrap multi-arg resume helper commands first (Jake's Resume / standard templates)
  text = replaceCommandWithArg(text, /\\href\b/g, (args) => args[1] ?? '', 2);
  text = replaceCommandWithArg(text, /\\url\b/g, (args) => args[0] ?? '', 1);
  text = replaceCommandWithArg(
    text,
    /\\resumeSubheading\b/g,
    (args) => `\n${args.filter(Boolean).join(' — ')}\n`,
    4,
  );
  text = replaceCommandWithArg(
    text,
    /\\resumeProjectHeading\b/g,
    (args) => `\n${args.filter(Boolean).join(' — ')}\n`,
    2,
  );
  text = replaceCommandWithArg(text, /\\resumeItem\b/g, (args) => `\n- ${args[0] ?? ''}\n`, 1);
  text = replaceCommandWithArg(text, /\\resumeSubItem\b/g, (args) => `\n- ${args[0] ?? ''}\n`, 1);

  // Drop non-content layout/styling commands taking 1-2 braced args
  text = replaceCommandWithArg(
    text,
    /\\(?:vspace|hspace|setlength|addtolength|pagestyle|thispagestyle|fontsize|fontfamily|selectfont|color|textcolor|definecolor|includegraphics|input|include|label|ref|cite|bibliographystyle|bibliography|setlist)\*?\b/g,
    () => ' ',
    1,
  );
  text = replaceCommandWithArg(text, /\\tabularnewline\b/g, () => '\n', 0);

  // Unwrap formatting macros (run twice to peel nested \textbf{\emph{...}})
  const formatCmd =
    /\\(?:textbf|textit|emph|underline|texttt|textsc|textsf|textrm|textnormal|textup|textsl|textmd|mbox|makebox|parbox|raisebox|small|footnotesize|large|Large|LARGE|huge|Huge|normalsize)\b/g;
  text = replaceCommandWithArg(text, formatCmd, (args) => args[0] ?? '', 1);
  text = replaceCommandWithArg(text, formatCmd, (args) => args[0] ?? '', 1);

  // Structural markers
  text = text.replace(/\\item(?:\[[^\]]*\])?\s*/g, '\n- ');
  text = text.replace(/\\\\\*?(?:\[[^\]]*\])?/g, '\n');
  text = text.replace(/\\par\b/g, '\n');
  text = text.replace(/\\newline\b/g, '\n');
  text = text.replace(
    /\\(?:hfill|vfill|quad|qquad|enspace|thinspace|smallskip|medskip|bigskip)\b/g,
    ' ',
  );
  text = text.replace(/\\(?:begin|end)\{[^}]*\}(?:\[[^\]]*\])?(?:\{[^}]*\})?/g, '\n');
  text = text.replace(
    /\\(?:toprule|midrule|bottomrule|hline|cline\{[^}]*\}|noindent|centering|raggedright|raggedleft|clearpage|newpage|hrulefill|dotfill|break|protect)\b/g,
    ' ',
  );

  // Drop FontAwesome / decorative icon macros
  text = text.replace(/\\fa[A-Za-z0-9]+\b(?:\[[^\]]*\])?/g, ' ');

  // Unescape standard LaTeX literal characters
  text = text
    .replace(/\\#/g, '#')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\\$/g, '$')
    .replace(/\\_/g, '_')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}')
    .replace(/\\textasciitilde(?:\{\})?/g, '~')
    .replace(/\\textasciicircum(?:\{\})?/g, '^')
    .replace(/\\textbackslash(?:\{\})?/g, '\\')
    .replace(/~/g, ' ')
    .replace(/---/g, '—')
    .replace(/--/g, '–');

  // Remove remaining unknown control words (preserving literal punctuation already unescaped)
  text = text.replace(/\\[A-Za-z@]+\*?/g, ' ');
  // Remove leftover grouping braces and tabular column separators
  text = text.replace(/[{}]/g, ' ');
  text = text.replace(/&/g, ' ');

  // Collapse whitespace per line
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0 && line !== '-')
    .join('\n');
}

function checkBraceBalance(source: string): boolean {
  let depth = 0;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

/**
 * Parses a LaTeX resume (.tex) into clean ATS-scannable plain text and named sections.
 * Pure TypeScript — does not require TeX Live or any external binary.
 */
export function parseLatexResume(rawLatex: string): ParsedLatexResume {
  const warnings: string[] = [];
  const stripped = stripLatexComments(rawLatex);

  if (/\\includegraphics\b/.test(stripped)) {
    warnings.push(
      'Contains \\includegraphics — ensure key skills or contact details are not embedded inside images.',
    );
  }
  if (!checkBraceBalance(stripped)) {
    warnings.push('Unbalanced curly braces detected; check that your .tex compiles cleanly.');
  }

  const beginDocIdx = stripped.indexOf('\\begin{document}');
  const hasDocumentEnv = beginDocIdx !== -1;
  let body = stripped;
  if (hasDocumentEnv) {
    body = stripped.slice(beginDocIdx + '\\begin{document}'.length);
    const endDocIdx = body.indexOf('\\end{document}');
    if (endDocIdx !== -1) {
      body = body.slice(0, endDocIdx);
    }
  } else {
    warnings.push(
      'No \\begin{document} marker found — parsing the entire input as resume content.',
    );
  }

  const sectionRegex = /\\section\*?\b/g;
  const markers: Array<{ start: number; contentStart: number; heading: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = sectionRegex.exec(body)) !== null) {
    let pos = match.index + match[0].length;
    while (pos < body.length && /\s/.test(body[pos]!)) pos += 1;
    if (body[pos] === '[') {
      const closeBracket = body.indexOf(']', pos + 1);
      if (closeBracket !== -1) pos = closeBracket + 1;
    }
    const arg = readBracedArg(body, pos);
    if (!arg) continue;
    const heading = cleanLatexFragment(arg.content).replace(/\s+/g, ' ').trim();
    if (!heading) continue;
    markers.push({
      start: match.index,
      contentStart: arg.endIndex,
      heading,
    });
  }

  const sections: ParsedResumeSection[] = [];
  if (markers.length === 0) {
    const cleaned = cleanLatexFragment(body);
    if (cleaned) {
      sections.push({ heading: 'Resume', kind: 'OTHER', text: cleaned });
    }
  } else {
    const intro = cleanLatexFragment(body.slice(0, markers[0]!.start));
    if (intro) {
      sections.push({ heading: 'Header', kind: 'SUMMARY', text: intro });
    }
    for (let i = 0; i < markers.length; i++) {
      const current = markers[i]!;
      const nextStart = i + 1 < markers.length ? markers[i + 1]!.start : body.length;
      const sectionBody = cleanLatexFragment(body.slice(current.contentStart, nextStart));
      sections.push({
        heading: current.heading,
        kind: classifySectionKind(current.heading),
        text: sectionBody,
      });
    }
  }

  const plainText = sections
    .map((s) =>
      s.kind === 'SUMMARY' && s.heading === 'Header' ? s.text : `${s.heading}\n${s.text}`,
    )
    .join('\n\n')
    .trim();

  if (plainText.length < 120) {
    warnings.push('Very little readable text extracted from this .tex file.');
  }

  return {
    plainText,
    sections,
    warnings,
    hasDocumentEnv,
  };
}
