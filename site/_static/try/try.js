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
   The terminal for the interactive examples page. xterm.js draws the
   screen and hands over keystrokes; the line editing here stands in for
   the readline a real terminal session would have. Koskari itself runs
   in worker.js.

   author: Christopher O'Brien <obriencj@gmail.com>
   license: GNU General Public License v3
*/


const CONFIG = JSON.parse(document.getElementById("try-config").textContent);
const SAMPLES = JSON.parse(document.getElementById("try-samples").textContent);

const DIM = "\x1b[2m";
const RESET = "\x1b[0m";
const ERASE_LINE = "\r\x1b[K";


// A phone-width terminal at the desktop size holds under 40 columns,
// which wraps the samples mid-token, so narrow screens get a smaller
// font that keeps the longest sample line (about 48 columns) whole.
const NARROW = matchMedia("(max-width: 480px)");


function font_size() {
  return NARROW.matches ? 11 : 14;
}


const term = new Terminal({
  convertEol: true,
  cursorBlink: true,
  fontFamily: '"JetBrains Mono", monospace',
  fontSize: font_size(),
  theme: {
    background: "#1c1812",
    foreground: "#EDE6D7",
    cursor: "#E8B84A",
    selectionBackground: "#3a342a",
  },
});
const fit = new FitAddon.FitAddon();
term.loadAddon(fit);
term.open(document.getElementById("try-terminal"));


function refit() {
  const size = font_size();
  if (term.options.fontSize !== size)
    term.options.fontSize = size;
  fit.fit();
}


refit();
addEventListener("resize", refit);
// The cell size is measured from the font, so measure again once the
// web font has replaced the fallback.
document.fonts.ready.then(refit);


let worker = null;
let prompt = null;
let buffer = "";
let cursor = 0;
let queued = [];
const history = [];
let history_at = 0;


// The worker colors a line asynchronously. Until a line's colored form
// arrives it is drawn with the last colored prefix it extends, or plain,
// then drawn again if still current. A sent line waits briefly for its
// colors so it stays colored in the scrollback.
const COLOR_WAIT_MS = 150;
let colored = { text: "", ansi: "" };
let requested = null;
let sending = null;


function render(text) {
  if (colored.text === text)
    return colored.ansi;
  if (worker && text.trim() && requested !== text) {
    requested = text;
    worker.postMessage({ type: "color", text });
  }
  if (colored.text && text.startsWith(colored.text))
    return colored.ansi + text.slice(colored.text.length);
  return text;
}


function take_colored(text, ansi) {
  colored = { text, ansi };
  if (prompt === null || buffer !== text)
    return;
  redraw();
  if (sending === text)
    finish_send(text);
}


function redraw() {
  term.write(ERASE_LINE + prompt + render(buffer));
  const back = buffer.length - cursor;
  if (back > 0)
    term.write(`\x1b[${back}D`);
}


function set_line(text) {
  buffer = text;
  cursor = text.length;
  redraw();
}


function insert(text) {
  buffer = buffer.slice(0, cursor) + text + buffer.slice(cursor);
  cursor += text.length;
  redraw();
}


function browse_history(step) {
  const at = history_at + step;
  if (at < 0 || at > history.length)
    return;
  history_at = at;
  set_line(history[at] ?? "");
}


function send(line) {
  if (sending !== null)
    return;
  render(line);
  if (requested !== line || colored.text === line) {
    finish_send(line);
    return;
  }
  sending = line;
  setTimeout(() => {
    if (sending === line && prompt !== null)
      finish_send(line);
  }, COLOR_WAIT_MS);
}


function finish_send(line) {
  sending = null;
  term.write("\n");
  if (line.trim() && history[history.length - 1] !== line)
    history.push(line);
  history_at = history.length;
  prompt = null;
  buffer = "";
  cursor = 0;
  worker.postMessage({ type: "line", line });
}


// A queued line carries its own indent, so it replaces the one offered.
function send_queued() {
  set_line(queued.shift());
  send(buffer);
}


function take_prompt(text, indent) {
  prompt = text;
  buffer = indent;
  cursor = indent.length;
  redraw();
  if (queued.length)
    send_queued();
  replay_typeahead();
}


function interrupt() {
  if (prompt === null) {
    term.write("\n");
    restart("Interrupted. A running evaluation cannot be stopped, so the"
            + " session has restarted.");
    return;
  }
  term.write("^C\n");
  sending = null;
  queued = [];
  typeahead = [];
  prompt = null;
  buffer = "";
  cursor = 0;
  worker.postMessage({ type: "signal", name: "interrupt" });
}


function end_of_input() {
  if (prompt === null || buffer)
    return;
  prompt = null;
  term.write("\n");
  worker.postMessage({ type: "signal", name: "eof" });
}


function paste(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const last = lines.pop();
  if (lines.length && buffer.trim())
    lines[0] = buffer + lines[0];
  queued.push(...lines);
  if (queued.length) {
    if (prompt !== null)
      send_queued();
    if (last)
      queued.push(last);
    return;
  }
  if (last)
    insert(last);
}


const KEYS = {
  "\x03": interrupt,
  "\x04": end_of_input,
  "\x0c": () => { term.clear(); if (prompt !== null) redraw(); },
  "\x15": () => set_line(""),
  "\x01": () => { cursor = 0; redraw(); },
  "\x05": () => { cursor = buffer.length; redraw(); },
  "\x1b[H": () => { cursor = 0; redraw(); },
  "\x1b[F": () => { cursor = buffer.length; redraw(); },
  "\x1b[A": () => browse_history(-1),
  "\x1b[B": () => browse_history(1),
  "\x1b[C": () => { cursor = Math.min(cursor + 1, buffer.length); redraw(); },
  "\x1b[D": () => { cursor = Math.max(cursor - 1, 0); redraw(); },
  "\x1b[3~": () => {
    buffer = buffer.slice(0, cursor) + buffer.slice(cursor + 1);
    redraw();
  },
  "\x7f": () => {
    if (cursor === 0)
      return;
    buffer = buffer.slice(0, cursor - 1) + buffer.slice(cursor);
    cursor -= 1;
    redraw();
  },
  "\r": () => send(buffer),
};


// Input that arrives while no prompt is ready (the previous line is
// still evaluating, or waiting on its colors) is held and replayed at
// the next prompt, so typing ahead is not lost. Ctrl+C never waits.
let typeahead = [];


function ready_for_input() {
  return prompt !== null && sending === null;
}


function replay_typeahead() {
  const pending = typeahead;
  typeahead = [];
  for (const data of pending) {
    if (ready_for_input())
      take_input(data);
    else
      typeahead.push(data);
  }
}


term.onData((data) => {
  if (data !== "\x03" && !ready_for_input()) {
    if (worker)
      typeahead.push(data);
    return;
  }
  take_input(data);
});


function take_input(data) {
  const key = KEYS[data];
  if (key) {
    if (prompt !== null || data === "\x03")
      key();
    return;
  }
  if (data.startsWith("\x1b"))
    return;
  if (data.length > 1 || data === "\n") {
    paste(data);
    return;
  }
  if (prompt !== null && data >= " ")
    insert(data);
}


function session_over(text) {
  prompt = null;
  term.write(`${DIM}${text}${RESET}\n`);
  worker.terminate();
  worker = null;
  term.write(`${DIM}Use Restart to begin a new session.${RESET}\n`);
}


const HANDLERS = {
  status: ({ text }) => term.write(`${ERASE_LINE}${DIM}${text}${RESET}`),
  ready: () => term.write(ERASE_LINE),
  output: ({ text }) => term.write(text),
  prompt: ({ prompt: text, indent }) => take_prompt(text, indent),
  colored: ({ text, ansi }) => take_colored(text, ansi),
  ended: () => session_over("Session ended."),
  failed: ({ text }) => session_over(`The session stopped: ${text}`),
  crashed: () => session_over(
      "The session crashed, most likely from recursion too deep for"
      + " the browser's stack."),
};


function current_sample() {
  return SAMPLES.find((sample) => sample.id === location.hash.slice(1));
}


function show_source(sample) {
  term.write(`${DIM}; ${sample.filename}${RESET}\n\n${sample.ansi}\n`);
}


function restart(notice) {
  if (worker)
    worker.terminate();

  prompt = null;
  buffer = "";
  cursor = 0;
  queued = [];
  colored = { text: "", ansi: "" };
  requested = null;
  sending = null;
  typeahead = [];
  term.reset();

  const sample = current_sample();
  if (sample)
    show_source(sample);
  if (notice)
    term.write(`${DIM}${notice}${RESET}\n`);

  worker = new Worker(`/_static/try/worker.js?v=${CONFIG.scripts}`,
                      { type: "module" });
  worker.onmessage = ({ data }) => HANDLERS[data.type](data);
  worker.onerror = ({ message }) => session_over(`The session stopped: ${message}`);
  worker.postMessage({
    type: "start",
    config: {
      ...CONFIG,
      base: location.href,
      source: sample?.source,
      filename: sample?.filename,
    },
  });
  term.focus();
}


document.getElementById("try-restart").addEventListener(
    "click", () => restart());
addEventListener("hashchange", () => restart());
restart();


// The end.
