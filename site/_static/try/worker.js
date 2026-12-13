/*
   This library is free software; you can redistribute it and/or modify
   it under the terms of the GNU General Public License as published by
   the Free Software Foundation; either version 3 of the License, or
   (at your option) any later version.

   This library is distributed in the hope that it will be useful, but
   WITHOUT ANY WARRANTY; without even the implied warranty of
   MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
   General Public License for more details.

   You should have received a copy of the GNU General Public License
   along with this library; if not, see <http://www.gnu.org/licenses/>.
*/


/*
   One Koskari session in a Web Worker, so a long evaluation cannot
   freeze the page and a runaway one can be ended by terminating the
   worker. The page sends lines; the worker sends output and prompts.

   author: Christopher O'Brien <obriencj@gmail.com>
   license: GNU General Public License v3
*/


const SESSION = `
import asyncio
import inspect
import traceback

from koskari.cli.launch import run_command, run_entry
from koskari.cli.repl import repl
from koskari.lexer.discovery import special_names_for_repl
from koskari.lexer.tokens import tokenize
from koskari.module import new_module


waiting = None
special_names = special_names_for_repl()


def colorize(text, styles):
    # tokenize skips only the whitespace between tokens, so each token
    # is the next occurrence of its text. Anything that breaks that,
    # or fails to tokenize, leaves the line uncolored.
    parts = []
    pos = 0
    try:
        for tok in tokenize(text, '<input>', special_names=special_names):
            start = text.find(tok.text, pos)
            if start < 0:
                return text
            style = styles.get(tok.type)
            parts.append(text[pos:start])
            parts.append(f"\\x1b[{style}m{tok.text}\\x1b[0m"
                         if style else tok.text)
            pos = start + len(tok.text)
    except Exception:
        return text
    parts.append(text[pos:])
    return "".join(parts)


async def prompter(prompt, default=''):
    global waiting

    waiting = asyncio.get_running_loop().create_future()
    post_prompt(prompt, default)
    return await waiting


def deliver(line):
    waiting.set_result(line)


def signal(name):
    kinds = {'eof': EOFError, 'interrupt': KeyboardInterrupt}
    waiting.set_exception(kinds[name]())


async def run_sample(mod, source, filename):
    try:
        await run_command(
            mod, source,
            filename=filename, layout=True, interactive=True)
        status = run_entry(mod)
        if inspect.isawaitable(status):
            await status
    except Exception:
        traceback.print_exc()


async def session(source, filename):
    mod = new_module("__main__", system=True)
    if source is not None:
        await run_sample(mod, source, filename)
    try:
        await repl(mod, prompter=prompter, quiet=source is not None)
    except SystemExit:
        pass
`;


let deliver = null;
let raise_signal = null;
let colorize = null;


function post(type, fields) {
  self.postMessage({ type, ...fields });
}


function output() {
  const decoder = new TextDecoder();
  return {
    write(buffer) {
      post("output", { text: decoder.decode(buffer, { stream: true }) });
      return buffer.length;
    },
  };
}


async function load_koskari(py, config) {
  if (config.wheel) {
    await py.loadPackage(new URL(config.wheel, config.base).href);
    return;
  }
  await py.loadPackage("micropip");
  await py.pyimport("micropip").install.callKwargs(config.requirement, { pre: true });
}


async function start(config) {
  post("status", { text: "Loading Python..." });
  const { loadPyodide } = await import(`${config.pyodide}pyodide.mjs`);
  const py = await loadPyodide();

  post("status", { text: "Loading Koskari..." });
  await load_koskari(py, config);
  py.setStdout(output());
  py.setStderr(output());

  py.globals.set("post_prompt", (prompt, indent) => {
    post("prompt", { prompt, indent });
  });
  await py.runPythonAsync(SESSION);
  deliver = py.globals.get("deliver");
  raise_signal = py.globals.get("signal");
  const styles = py.toPy(config.styles ?? {});
  const color = py.globals.get("colorize");
  colorize = (text) => color(text, styles);

  post("ready", {});
  const session = py.globals.get("session");
  await session(config.source, config.filename);
  post("ended", {});
}


// A fatal error inside the interpreter surfaces here, from whatever
// callback was running, and leaves nothing able to prompt again.
self.addEventListener("unhandledrejection", () => post("crashed", {}));


self.onmessage = ({ data }) => {
  switch (data.type) {
    case "start":
      start(data.config).catch((error) => {
        post("failed", { text: String(error) });
      });
      break;
    case "line":
      deliver(data.line);
      break;
    case "signal":
      raise_signal(data.name);
      break;
    case "color":
      if (colorize)
        post("colored", { text: data.text, ansi: colorize(data.text) });
      break;
  }
};


// The end.
