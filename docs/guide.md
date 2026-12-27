# User guide

How to work with dendronotes: notes, synapses, tasks, drawings, sharing and the Admin Area.
For installing and running it see [installation](installation.md); for signing in with Keycloak
or Active Directory see [authentication](authentication.md).

- [Vocabulary](#vocabulary)
- [The window](#the-window): sidebar, columns, phones
- [Writing notes](#writing-notes): edit and read, [properties](#properties), code, diagrams, export
- [Synapses](#synapses): connecting notes, unlinked mentions, renaming
- [Tasks and calendar](#tasks-and-calendar)
- [Finding notes](#finding-notes): quick switcher, search, tags, graph
- [Files and folders](#files-and-folders): moving, sorting, attachments, copying, trash
- [Templates and daily notes](#templates-and-daily-notes)
- [Drawings](#drawings): in notes, shapes, lines, turning, frames, icons, downloading
- [Working together](#working-together): editing at once, history, comments, links
- [Quick capture and offline reading](#quick-capture-and-offline-reading)
- [Accounts, somas and the Admin Area](#accounts-somas-and-the-admin-area)
- [Settings and colors](#settings-and-colors): your own, those of the soma, themes
- [Keyboard shortcuts](#keyboard-shortcuts)

New to dendronotes? The **tutorials** in the app (the book at the bottom of the sidebar) are short
step-by-step guides to the essentials: the first note, synapses, tasks, files, drawings, working
together, links, search and export, and a Markdown cheat sheet.

## Vocabulary

| Term        | Meaning                                                                          |
|-------------|----------------------------------------------------------------------------------|
| **soma**    | A folder that holds notes, the cell body everything grows from. Plural: somas. Every account has its own. |
| **note**    | A Markdown file in the soma.                                                     |
| **synapse** | A connection between two notes, e.g. the wiki link `[[Note]]`. Plural: synapses. |
| backlinks   | The synapses pointing *to* a note (the column "leads here").                      |

Files in a soma remain plain, Obsidian-compatible Markdown; the wiki link syntax is the usual
`[[Note]]`, `[[Note|Alias]]` and `[[Note#Heading]]`. A folder you use with Obsidian can be opened
as a soma.

## The window

- **Sidebar.** At the top is the soma: a click on its name switches to another one and opens its
  menu (new, share, settings, ZIP, trash, rename, delete). Below it are *New note*, *Tasks*,
  *Calendar* and *Graph*, then the files. The line at the bottom holds your picture, the bell, the
  Admin Area (for admins), the tutorials and the settings. The button next to the logo shows and
  hides the sidebar. In a narrow window it lies over the note and closes with Escape or a click
  beside it.
- **A note and its neighbors.** The open note stands between two columns: **leads here** on the
  left lists the notes with a synapse to it, **leads to** on the right the notes it points to.
  Lines join them to the title and to the synapses in the text. A click goes to that note, so you
  can walk through a soma from synapse to synapse. A note that does not exist yet reads "not
  written yet"; a click creates it. Where there is no room for three columns, both lists stand on
  the left.
- **Room for the note.** Drag the line between a column and the note to make the column wider or
  narrower; a double-click gives it its usual width back. The small arrow beside "leads here" or
  "leads to" puts that list away, and so does pulling it together as far as it goes. The arrow
  that stays at the edge brings it back. Widths and lists are kept in this browser. On a phone
  each column has a page of its own instead.
- **Below the note** stands where it is: soma, folders, name. On the right are the others in the
  note, the number of words and whether everything is saved. The arrows at the top go back and
  forth along the way you came.
- **At the top right.** The pencil and the book switch between writing and reading. The three dots
  open the menu of the note: comments, headings and mentions, insert drawing, share, history,
  download, print. The magnifier opens the [quick switcher](#finding-notes).
- **Other places** use the same columns. Tasks, calendar, graph, tutorials and the Admin Area show
  what there is to choose from on the left and, where it helps, details of what you chose on the
  right.
- **On phones** the columns are pages: swipe between them, or tap their names in the switch at the
  bottom ("Leads here", "Note", "Leads to"). Comments, headings and mentions open on a sheet over
  the note; the cross or a tap beside it closes it. "Back" first closes the sidebar, the sheet or
  the page beside the note, then leaves the note.

## Writing notes

- **Edit and Read.** The editor renders Markdown as you type (live preview); the line with the
  cursor shows its syntax. The reading view shows the finished note. Switch with the pencil and
  the book at the top right or ⌘E / Ctrl+E. A right-click in the text inserts headings, bold and
  italic text, code, links, synapses, lists, tasks, quotes, code blocks, tables and lines, so you
  need not know the syntax; Shift with a right-click keeps the browser's own menu.
- **Title.** The note's name stands above the text. Editing it renames the note; synapses to
  it follow when the setting for that is on.
- **Code.** Code blocks name their language after the opening fence (` ```go `, ` ```python `)
  and are highlighted in the editor and the reading view.
- **Diagrams.** A code block in the language `mermaid` is drawn as a diagram: flowcharts,
  sequence, class, state and ER diagrams, Gantt and pie charts and the other kinds
  [Mermaid](https://mermaid.js.org/intro/syntax-reference.html) knows. Diagrams show in the
  reading view, in embedded notes and behind public links; in the editor a diagram stands in for
  its code until the cursor enters the block (a click on the diagram puts it there). A diagram
  with a mistake shows its code with the first line of the error below it. Diagrams take their
  colors from the app and follow its theme, so colors set in the diagram (`style`, `classDef`, a
  theme) are left out. Labels are plain text without HTML, and `click` links in a diagram do
  nothing. A Gantt chart over many months may crowd its dates: `axisFormat %b` and `tickInterval
  1month` in the chart thin them out.
- **Embedded notes.** `![[Note]]` shows another note inside this one in the reading view,
  `![[Note#Heading]]` only that section (up to three levels deep).
- **Saving.** The server writes a note about a second after typing stops, at the latest every
  five seconds while typing goes on ("Saving …", then "Saved"); ⌘S / Ctrl+S saves at once.
  Files keep their line breaks (also Windows-style) and a byte order mark. Without a
  connection, the status says so, the changes stay in the tab and are sent as soon as the
  connection is back, also if the server restarted meanwhile: they are merged into the current
  text.
- **Export.** The menu of the note (the three dots at the top right) saves it as Markdown with its
  title ("Download as Markdown") or prints it ("Print or save as PDF"): the title and the reading
  view on white paper.

### Properties

The front matter at the top of a note (the YAML between two `---` lines, as Obsidian writes it)
shows as a form below the title, in the editor and in the reading view.

- **Fields.** Each field fits its value: text, a number, a checkbox, a date, a date with a time,
  or a list shown as chips (`tags` and `aliases` among them). In a list Enter adds an item and
  Backspace in the empty field removes the last one; a click on a tag opens the search for it.
- **Changing properties.** The icon in front of a property changes its type, its name can be
  edited to rename it, × removes it, and "Add property" adds one. In a note without front matter
  "Add property" is in the right-click menu of the editor.
- **What is written.** Every change edits the note's text exactly where that property is: the
  order, quotes and comments of everything else stay as they are, others editing the note see it
  at once, and ⌘Z / Ctrl+Z undoes it. Nothing but the front matter is written, so notes stay
  compatible with Obsidian.
- **As text.** "Show as YAML" below the properties shows the front matter as text while the note
  is open. YAML the form cannot read safely (anchors, tags, quoted text over several lines, a key
  used twice) always stays text, and a value the form cannot hold, such as a nested map, appears
  as YAML in its row.

Viewers, and everyone in read-only notes, see the form without changing it.

## Synapses

- **Synapses.** Type `[[` for suggestions from the soma, and `[[Note#` for the headings of
  that note (`[[#` for this note's own). Click a synapse to open the note;
  in the editor, on the line you are editing, hold ⌘ / Ctrl while clicking. A synapse whose
  note does not exist yet is shown dashed; clicking it creates the note next to the current
  one (or at the path given, e.g. `[[Projects/Idea]]`). Markdown links to notes, such as
  `[Text](Other.md)`, are synapses too.
- **In a table** a plain `|` would end the cell: write a backslash before it, `[[Note\|Alias]]`, and
  the same for the width of a picture or drawing, `![[photo.png\|300]]`.
- **Neighbors.** The columns beside a note list the notes that lead to it and the ones it leads
  to, see [The window](#the-window).
- **Headings and mentions**, in the menu of the note (the three dots at the top right), stands in
  the right column until its cross puts it away: the headings of the note, and the sentences in
  which other notes mention it. A click opens the note at that line.
- **Unlinked mentions.** Under "not linked yet" the same column lists the notes that name this
  note as plain text without a synapse to it: its title, or one of the aliases in its front matter
  (`aliases: [Beds, North bed]`). Whole words count, regardless of case; text in code, in synapses
  and links, in HTML, in tags and in a note's front matter does not. Each mention shows its line;
  a click opens the note there. **Link** (for everyone who may change notes) turns that one
  mention into a synapse: `[[Garden plan]]`, or `[[Garden plan|garden plan]]` where the text is
  written differently, so the note reads as before. Where the name alone would lead to another
  note of the same name, the folder is added (`[[Projects/Garden plan]]`); in a table row, where
  `|` would split the cell, it becomes a Markdown link. If the line has changed since the list was
  loaded, nothing is written and the list is loaded again. The note then appears under "mentioned
  in", and its history keeps the change ("Mentions turned into synapses").
- **Renaming and moving.** Synapses in other notes are rewritten so they keep pointing to the
  renamed or moved note (Markdown links included), and so are embeds and links to renamed or
  moved attachments (`![[photo.png]]`, `![](photo.png)`, `[report](report.pdf)`), unless
  switched off in the settings. A note that was changed by someone else in that moment is left
  alone and reported.

## Tasks and calendar

- **Tasks.** `- [ ] something` in a note is a checkbox (right-click › Task), `- [x]` a ticked one.
  A checkbox counts as a task when it carries `#task` or a due date, so that a shopping list stays
  a shopping list: `- [ ] Call the plumber #task`, `- [ ] Pay the rent 📅 2026-12-24`. Due dates
  are written the way Obsidian's Tasks plugin does, or as `[due:: 2026-12-24]`; right-click › Due
  date puts in today's date, ready to change. *Tasks* in the sidebar lists the tasks of all notes,
  open, done or all, grouped by when they are due (overdue, today, the next 3 days, later, no
  date) or by note; the menu at the top right of the list chooses which, and its "Show every
  checkbox" adds the unmarked ones. The field at the top adds a task (with an optional date) to a
  note called Tasks, made when it is missing, or to the note that is open; it gets its mark on its
  own. The groups stand on the left, the notes the tasks come from on the right. *Filter tasks* in
  the same menu finds words and `#tags` (`#garden` also finds `#garden/beds`). A click on a task
  opens its note at that line; its box ticks it right there, also while the note is open
  somewhere. A task that changed in the meantime is not ticked; the list is loaded again instead.
  The tutorial "Tasks and due dates" shows it step by step.
- **Where a task stands.** Every open task with a date is in one of these stages: overdue (red),
  due today (accent color), due within the next 3 days (amber), later (muted); done tasks are
  struck through. The date shows its stage in the list, in the calendar and in the note itself, in
  the editor as in the reading view; pointing at it tells how far off it is ("Overdue by 2 days",
  "Due tomorrow"). *Tasks* in the sidebar tells how many are overdue in the soma. The stages move
  on at midnight and when you come back to the tab.
- **Calendar.** *Calendar* in the sidebar or in the quick switcher, or the address
  `/s/<soma>/calendar`, shows the tasks of the soma on the day they are due, by month, week or day
  (the menu at the top right). Arrows go back and forth, *Today* comes back, and the months on the
  left jump further. A click on a day shows its tasks on the right, with a button for its daily
  note. Each task can be ticked right there, and a click on its text opens the note at its line.
  *Show done* in the menu adds finished tasks, and the filter works like the one in the task list.
  Today's day view also lists what is overdue. The browser remembers the view you chose. On a
  phone the month shows dots; a tap on a day opens its tasks.
- **Reminders.** With e-mail set up on the server, the profile offers a morning e-mail about tasks
  due soon or overdue (see [E-mail](#e-mail)).
- **Without tasks or calendar.** Each soma can do without them: *Soma settings …* in the menu of
  the soma (its name at the top of the sidebar) has a switch for either, for everyone with full
  access to the soma. They are then gone for everyone in it, from the sidebar and the quick
  switcher; without tasks, the soma is also left out of the reminders. Notes stay as they are:
  checkboxes can still be ticked and dates keep their color, and everything is back when you
  switch it on again. The calendar without the tasks still shows what has a date.

## Finding notes

- **Quick switcher** (⌘K or ⌘O / Ctrl+K or Ctrl+O, or the magnifier at the top right). Type a part
  of a note's name and open it with Enter; Shift+Enter creates a note with that name. It also
  leads to other places when you type their name: today's, the previous and the next daily note,
  tasks, calendar, graph, search, trash, settings, tutorials and the Admin Area. Its last entry
  searches the text of all notes for what you typed.
- **Search** (⌘⇧F / Ctrl+Shift+F, or from the quick switcher). Words match their beginning,
  `"quoted text"` an exact phrase and `#tag` a tag, including nested tags such as `#garden/beds`;
  case and accents are ignored. A result opens the note at the matching line. The results take the
  place of the files in the sidebar. With an empty search field it lists all tags.
- **Tags.** `#tag` anywhere in the text (not in code) or a `tags:` list in the front matter.
- **Graph** (⌘⇧G / Ctrl+Shift+G, or *Graph* in the sidebar). All notes as nodes, synapses as
  lines, sized by their number of synapses; unresolved synapses point to dashed nodes. Hover a
  note to see its neighborhood. A click chooses it: the right column shows what leads there and
  where it leads, and a second click opens it. Drag to arrange, scroll or use the buttons to zoom.
  The folders on the left show where in the graph their notes lie. In the menu beside the zoom
  buttons, "Around …" shows only the neighborhood of the note opened last, one to three steps
  deep; notes without synapses, unresolved synapses and drawings can be hidden there too.

## Files and folders

- **File tree.** Drag entries onto a folder to move them. ⌘-click (Ctrl-click) picks several
  entries and Shift-click a range; the bar that appears above them moves them to another folder or
  deletes them together, and dragging one of them takes them all along. The sort button above the
  files orders them by name, last change, creation or by hand; each person chooses for themselves
  (the browser remembers it per soma). Sorted by hand, drag entries into place: that order is the
  same for everyone in the soma and comes back whenever you sort by hand again. Folders always
  come first.
- **On phones and tablets** rest your finger on a file or folder for a moment: the same menu
  opens as with a right-click, with *Rename*, *Move to …* and *Delete*. On phones files are not
  dragged, so that swiping always scrolls.
- **Attachments.** Paste an image or drop files into the editor: they are uploaded next to the
  note and embedded as `![[photo.png]]`. Files dropped on a folder in the sidebar go into that
  folder, and "Upload files" behind the arrow next to *New note* puts them beside the open note;
  whole folders from the Finder or Explorer arrive with everything in them. Embeds show images
  (`![[photo.png|300]]` sets the width), audio and video players; other files, such as PDFs,
  become links that open them. Standard Markdown works too: `![alt](photo.png)`,
  `[report](report.pdf)`. Clicking a file in the sidebar shows it with its size and a download
  button. Images from other hosts are never loaded.
- **What can be uploaded.** Images (PNG, JPEG, GIF, WebP, AVIF, BMP, ICO, SVG), PDF, audio (MP3,
  WAV, Ogg, FLAC, M4A), video (MP4, WebM, MOV), text (Markdown, TXT, CSV, JSON) and zip files, up
  to `DENDRONOTES_MAX_UPLOAD_MB` (25 MB). The content must match the extension.
- **Copying to a soma.** *Copy to soma …* in the right-click menu of an entry copies a note, a
  drawing, any other file or a whole folder into a folder of a soma where you may create entries
  (contributor or more), the open soma included; seeing the original is enough. A taken name gets
  a number, inside a copied folder everything keeps its name. The copy starts fresh: comments,
  links and earlier versions stay with the original, and synapses are resolved in the new soma.
  Files that soma would not take as an upload (other file types, broken drawings) stay behind and
  are named. A copy holds at most 5000 entries and 512 MB. A single note can bring the pictures
  and files it shows or links to: those in its folder keep their place relative to it, so its
  links keep working, the others go next to it.
- **Deleting and the trash.** The bin above the files deletes the open note, or everything that is
  selected there; it asks first. The trash itself is in the menu of the soma (its name at the top
  of the sidebar), for everyone who may delete. Deleted files and folders wait in the soma's
  `.trash` folder (the same place Obsidian uses) with who deleted them, when and from where.
  Restore puts them back where they were (missing folders are created again, an occupied name gets
  a " (n)" suffix); the owner can also delete single entries or everything for good, which takes
  their history along. After `DENDRONOTES_TRASH_DAYS` (7 days) entries are deleted for good on
  their own; for files put into the trash elsewhere, counted from when dendronotes first sees
  them. Deleted somas are not affected; admins restore or delete them.
- **Download as ZIP** (menu of the soma). All visible notes, files and folders of the soma as they
  are now; hidden folders such as `.trash` and `.obsidian` stay out.

## Templates and daily notes

- **Templates.** Notes in the soma's templates folder (`Templates/` unless an editor chose another
  one in the settings) are templates. "New note from template …" behind the arrow next to *New
  note*, or in a folder's right-click menu, lists them; pick one, then name the new note. It
  starts as a copy of the template with Obsidian's placeholders filled in: `{{title}}` (the new
  note's name), `{{date}}` and `{{time}}` (today as YYYY-MM-DD and the time as HH:mm),
  `{{date:dddd, D MMMM YYYY}}` or `{{time:h:mm A}}` with a format of your own, and offsets such as
  `{{date+7d:YYYY-MM-DD}}` (units y, M, w, d, h, m). Formats use the Moment.js tokens Obsidian
  uses; names of months and days are English. Templates are ordinary notes; nothing marks them in
  the file. The Markdown snippets of the right-click menu in the editor stay as they are.
- **Daily notes.** ⌘⇧D / Ctrl+Shift+D, "Today's daily note" in the quick switcher or in the menu
  next to "New note" open today's page, and the calendar has a button for the chosen day. Looking
  creates nothing: the note, by default `Journal/2026-12-04.md`, comes into being with the first
  thing you write. It starts from the daily note template if the soma has one. In a daily note
  `{{date}}` and `{{title}}` are its name, and `{{yesterday}}` and `{{tomorrow}}` name the days
  around it, so `[[{{yesterday}}]]` links back. On a daily note the menu of the note goes to the
  previous and the next daily note that exists and back to today's; the quick switcher offers them
  too. The folder appears only with the first daily note. Viewers open daily notes that exist;
  contributors also create them.
- **Settings for daily notes and templates** (Settings, ⌘, / Ctrl+,): the templates folder, the
  daily notes folder (empty for the top level), the name format (`YYYY-MM-DD`; a slash makes
  folders by date, as in `YYYY/MM/YYYY-MM-DD`) and the template for daily notes, with a preview
  of today's path. They are the same for everyone in the soma and kept on the server, never in
  the soma; editors change them. They follow a folder or template renamed in dendronotes.
  Obsidian keeps its own settings for these in `.obsidian`: set the same folder and format in
  both to share daily notes and templates.

## Drawings

Simple diagrams and sketches, each in a file of its own (`Name.drawing.svg`): a plain SVG that
any image viewer shows, with the editable drawing stored inside it. For Obsidian, git or a sync
tool it is an ordinary attachment.

- **A new drawing**: "New drawing" behind the arrow next to *New note* (or in the right-click menu
  of a folder). "Insert drawing" in the menu of a note (the three dots at the top right, while
  editing) puts a new drawing next to the note, embeds it at the cursor (`![[Drawing 2026-11-10
  1530.drawing.svg]]`) and opens it.
- **An existing drawing in a note**: type `![[` and pick it from the suggestions (they list
  drawings and images), or copy the line from "Embed in a note" in the drawing editor.
- **In a note** drawings show in place. A click shows one large: it fills the window. There a
  click looks closer and the next one goes back, dragging moves the drawing, and the wheel or two
  fingers zoom. Escape, the cross or a click beside the drawing closes it, on phones "back" too.
- **Room to draw.** In the drawing editor the canvas has the whole window beside the files. The
  notes that show the drawing ("leads here") are put away there until the arrow at the left edge
  brings them; this is kept apart from the lists beside a note.
- **Full screen.** The button with the two arrows at the top right, next to the zoom, leaves only
  the drawing and its tools on the screen. The same button, Escape or "Done" ends it. Escape does
  so even while something is selected; a click beside the shapes drops the selection. Browsers on
  iPhones do not hand over the whole screen: there the drawing fills the page.
- **Editing from a note**: the pencil at the corner of the drawing (with the mouse over it) or in
  the large view opens the drawing; "Done" goes back to the note. While you write, the handle at
  the lower corner sets the width (`|600`).
- **Saving.** Changes save about a second after the last one; "Done" goes back to the note. If
  someone else saved the drawing meanwhile, you choose whose version stays.
- **In the graph** drawings are small squares, joined by dotted lines to the notes that embed
  them. Embeds are not synapses; the "Drawings" switch hides them.

### Shapes, text and colors

The tools stand in a bar at the bottom of the canvas: rectangles, ellipses, diamonds, lines and
arrows, a pen, text, frames and icons. The button next to the diamond opens more shapes: triangle,
hexagon, parallelogram, cylinder, star and cloud (triangles and parallelograms can be flipped in
the properties). Double-click a shape to write in it.

The **properties** lie at the right of the canvas while there is something to set: with a shape
selected, or with a tool that draws. The last button of the bar puts them away and brings them
back, also with nothing selected (on phones they come only with it). They set the text to the
left, center or right and to the top, middle or bottom of the shape; it stays inside the outline
of round and slanted shapes too. Colors come from fixed slots that suit every color of the app,
light and dark; strokes can be switched to a sketchy look per drawing.

### Lines and arrows

- **Sticking to elements.** The ends of lines and arrows stick to shapes, text and icons and
  follow them when they move. An end dropped near the middle turns to face the other end; an end
  dropped anywhere else stays at that spot of the outline. With the line or arrow tool, the
  element under the pointer already shows where a line would stick: a dot on the outline at that
  spot, or a ring in the middle when the end will turn to face the other end.
- **Course.** Lines run straight, as a curve or at right angles (*Course* in the properties). A
  curve without points of its own bows gently; right angles find their own way.
- **Points.** A selected line shows its points, which can be dragged. Dragging one of the small
  dots between two points puts in a new one, and a double-click on a point takes it out. At right
  angles, drag a piece across to place it yourself; a double-click on a piece lets the line find
  its own way again.
- **Moving a line.** Dragging a line that sticks to elements bends it while its ends stay where
  they are; an end comes loose when it is dragged itself.
- **Label.** The label of a line can be dragged along the line and away from it, and keeps that
  place when the line changes.

### Turning

Shapes, text, icons and pictures turn with the round handle above the selection; several selected
elements turn together around their middle. The label of a line has a round handle of its own
above the label. Shift turns in steps of 15°, and on the way an angle settles on the right angles
(a label also along its line). *Angle* in the properties sets the angle by the degree or turns by
90°. Lines stick to the outline as it is turned. Frames stay upright.

### Selecting, arranging and grouping

- **Elements close together.** Where elements lie close or on top of each other, a second click
  on the selected one selects the next one underneath.
- **Arrange.** Several selected elements line up along their left, right, top or bottom edges or
  their middles, and spread out with equal gaps ("Arrange" in the properties, or the
  [keys](#in-the-drawing-editor)); arrows stay on their elements.
- **Groups.** Grouped elements are picked, moved and resized as one. A double-click goes into a
  group to pick what lies in it (groups can hold groups), Escape comes back out.
- **Locks.** A locked element is passed by when clicking, dragging a selection box or selecting
  all, so a background or a finished part stays where it is. A right-click on it unlocks it, and
  "Unlock all" in the properties unlocks every one.
- **Frames** (the tool next to the text, or "Put in a frame" for the selection) are containers
  with a title along the top, such as "Kubernetes cluster" or "VLAN 20". What is drawn in a frame
  or dropped into it belongs to it and moves along with it, and what is dragged out leaves it.
  Frames can lie in frames. Deleting, copying or reordering a frame takes what is in it along;
  "Remove frame, keep contents" in the right-click menu removes only the frame.

### Icons

The picture button among the tools opens the icons; a field above them finds one by name, and
every group folds away.

- **Built-in icons.** dendronotes brings 79 line icons of its own for project management,
  software development, cloud and networking. They take the line color and width like shapes and
  suit light and dark. Icons fill their box, and lines stick to what is drawn of them.
- **The soma's library.** Everyone with access uses it. Everyone who may create files adds PNG,
  JPEG, WebP, GIF or SVG pictures (scaled to at most 512 pixels; SVG only without scripts or
  external references); uploaders and editors delete them. A drawing keeps its own copy of the
  uploaded pictures it uses.
- **Icon packs.** A whole pack comes as a ZIP of SVG and PNG pictures (at most 20 MB and 500
  pictures). Its folders become **sections**, unless a section is chosen under "Upload to": then
  everything goes into that section, whatever folder it lies in.
- **Sections** are made, renamed and ordered by everyone who may add icons. Dragging an icon onto
  a section (or a right-click on it) moves it there; editors delete sections with their icons.
- **For everyone on the server**, admins fill a library of their own (*Admin Area → Icons*),
  shown after the soma's.
- **Color.** Pictures drawn in one dark color only (line icons, for example) are recognized when
  they are uploaded: the library shows them in the text color, and in a drawing they take a color
  like the built-in icons, ink by default, so they show on a dark page too. Colored pictures keep
  their own colors. Logos of other projects or companies usually must not be recolored: leave
  them in ink, which matches their black and white versions.

### Downloading

*Download* above an open drawing offers the SVG file itself (any image viewer shows it, and it
stays editable in dendronotes) or a PNG picture at twice its size, light or dark as the app is
shown. Text in the PNG uses the fonts of the system.

## Working together

- **Editing together.** Everyone who has a note open (other people the soma is shared with,
  or your own second tab) edits the same text at once: changes appear right away, the others'
  cursors and selections show with their names, and the bar at the bottom of the note shows who
  else is in it. Readers follow along in the reading view without being able to change anything.
- **Live updates.** Changes made outside dendronotes (another editor, git, a sync tool) appear
  right away: the files, search and backlinks update, and an open note takes over the change. If
  it was edited here at the same time, both are merged line by line; where both sides changed the
  same lines, both versions are kept one after the other (and a notice says so). Nothing is lost.
- **History** (in the menu of the note, the three dots at the top right). Every save is kept as a
  version: saves by the same people within ten minutes count as one, changes made outside
  dendronotes and restored versions get their own. The history lists who changed what and when,
  shows the changes from any version to the current note line by line, and, for everyone who may
  change notes, brings a version back (the current text stays in the history). It follows renames
  and the trash; versions older than `DENDRONOTES_HISTORY_DAYS` (90 days) are removed, but the
  newest version of every note always stays. The history lives in `DENDRONOTES_DATA_DIR/history/`,
  never in the soma.
- **Comments** (in the menu of the note, which carries a dot while threads are open). Select text
  in the editor or the reading view and press "Comment", or comment on the whole note. Everyone
  with access comments and replies, readers too; writers mark threads as done, authors change or
  delete their own comments, editors anyone's. The commented text is marked in the note and found
  again after edits; if it is gone, the thread says so. `@user name` lets someone with access
  know, and replies notify the others in the thread: the bell at the bottom of the sidebar lists
  both and jumps to the comment. Comments live in `state.db`, never in the note, and follow
  renames and the trash.
- **Links** ("Share" in the menu of the note, in the drawing editor or in the right-click menu of
  an entry), for notes and drawings:
  - *Link for people in this soma*: opens the entry for everyone with access to the soma, also
    after it was renamed or moved. Everyone with access can copy it.
  - *Public links*: anyone with the link reads the note or drawing without signing in, always as
    it is now. Pictures and drawings it shows go along; other notes stay hidden, so synapses and
    embedded notes appear as plain text. Editors create them, with an expiry from a day to a year
    or without one, and revoke them. A new link is shown only once: copy it then. While the entry
    lies in the trash, its links show nothing.

## Quick capture and offline reading

dendronotes can be installed as an app: *Install app* in Chrome or Edge (on Android also *Add
to Home screen*), *Share → Add to Home Screen* in Safari on iPhone and iPad. It then opens in a
window of its own.

- **Sharing into the inbox** (Android). Once installed, dendronotes appears in the share menu
  of other apps. What you share (text, a link, a page title) is added to the end of the inbox
  note as one list entry with the date and time of the phone, and the note opens:

  ```markdown
  - 2026-12-04 14:56 [Soil guide](<https://example.org/soil>)
    Read this later
  ```

  Safari does not offer installed web apps in its share menu; on iPhone and iPad a shortcut
  does the same (see [the API](api.md#quick-capture)).
- **The inbox** (settings → *Quick capture*): a soma (by default the soma used last) and a note
  in it (by default `Inbox.md`; a path such as `Capture/Inbox.md` works too). The note is
  created when it does not exist, which needs the role *Can add*; adding to an existing note
  needs *Can write*. Someone who has the note open sees the entry at once, and the history
  keeps it like any other change.
- **Reading offline.** The app and the notes opened lately on this device stay readable
  without a connection: the last 200 notes, with pictures, drawings and attachments up to
  10 MB each and 100 MB together. Without a connection a bar at the top of the app says so. A
  kept note shows when it was kept and opens for reading only; a note not opened lately says
  that it is not available offline. A note that was open when the connection went away stays
  editable, and its changes wait in the tab (see *Saving*).
- **Capturing offline.** What you share without a connection waits on the device and is added
  as soon as the connection is back, with the time you shared it.
- **Privacy.** The kept copies live only in this browser and belong to the account signed in.
  Signing out, a session that ends and another account signing in remove them; captures still
  waiting are sent first or dropped. Nothing is fetched from other servers. Reading offline
  needs HTTPS (or `localhost`), as browsers allow service workers only there.

### When the server cannot be reached

Signing in needs the server. The sign-in page says so when it gets no answer, instead of showing
a form that cannot work:

- **"Signing in needs a connection to the server"**: the browser gets no answer at all. The
  network is down, or it blocks the address, as some networks at work do.
- **"Something else answered in place of the server"**: a network filter, a proxy or the login
  page of a public Wi-Fi sent a page of its own.
- **A message of the server**, for example that it is restarting: try again in a moment.

*Try again* loads the page anew and checks your session too: if you are still signed in, you are
back in your notes. If it keeps failing in one network only, the way to the server is the
problem, not your account; [installation](installation.md#troubleshooting) says how to tell.

## Accounts, somas and the Admin Area

### Somas and sharing

- **Somas.** Every account has its own somas; new accounts start with an empty one called "Notes".
  The menu at the top of the sidebar changes the soma ("Switch soma") and creates, renames or
  deletes one. Each soma is a folder in `DENDRONOTES_SOMAS_DIR`, named after the soma when it is
  created (renaming the soma keeps the folder). Deleting a soma moves its folder to
  `DENDRONOTES_SOMAS_DIR/.trash/`; admins find it under *Somas → Deleted somas* and restore it
  with its notes and shares, or delete it for good. A soma registered from `DENDRONOTES_SOMA_DIR`
  keeps its folder where it is.
- **Sharing** ("Share soma …" in the menu of the soma). The owner adds people and groups by name,
  each with a role; every role includes the ones above it:

  | Role | May |
  |------|-----|
  | *Can read* (viewer) | read notes and files |
  | *Can write* (writer) | change existing notes and tick tasks |
  | *Can add* (contributor) | create notes, folders and files (uploads, new notes from synapses) |
  | *Full access* (editor) | rename, move and delete |
  | *Owner* | share, rename or delete the soma, hand it over ("Make owner"; the previous owner keeps full access) |

  Someone who gets a soma both personally and through groups has the highest of those roles.
  Somas shared with you are listed under "Shared with you"; "People with access …" shows who
  else is in and lets you leave a soma shared with you personally (access through a group
  stays). What a role does not allow is hidden in the interface and refused by the server.
  Changes to sharing take effect at once, also in browsers that have the soma open; someone
  who loses access is disconnected right away.

### Your profile

Your picture at the bottom of the sidebar opens a menu with the pages of your profile, and the
way to sign out:

- **Profile picture**: design one from a color, a pattern (dendrite, myelin rings, vesicles)
  and your initials, or upload a photo and place it in a circle. The browser crops the photo to
  a small square; the server stores it in `state.db`, encoded anew without metadata, and shows
  it only to people you share a soma with (and to admins). Pictures appear in the sidebar (yours),
  at the bottom of a note (the others in it), in the sharing dialog and in the Admin Area.
- **Name and e-mail**: accounts from single sign-on or a directory get them from there.
- **E-mail notifications**, when the server sends e-mails.
- **Password and sign-in**, for accounts with a password. A new password signs out your other
  sessions.
- **Two-factor sign-in** is on the same page: after the password, signing in
  also asks for a 6-digit code from an authenticator app on your phone (any app for time-based
  codes works). *Turn on …* asks for your password, then shows a QR code to scan (or a key to
  type into the app); enter the code the app shows to finish. You then see ten recovery codes,
  only this once: keep them in a safe place, for example your password manager. Each one signs
  you in once instead of a code (*Use a recovery code* on the sign-in page) when your phone is
  not at hand. The profile tells how many are left; *New recovery codes …* replaces them.
  *Turn off …* needs your password and a code. If you lost both the phone and the recovery
  codes, an admin can switch it off for you. Your open sessions and API tokens keep working
  either way.
- **API tokens** let scripts and shortcuts work as your account, only reading or also
  changing notes and files; see [the API](api.md#api-tokens).

### E-mail

When the server has an SMTP relay (see [installation](installation.md#e-mail)):

- With an address in your profile you get an e-mail when someone shares a soma with you, and
  one when a mention or a reply to your comments is still unread after a few minutes. Several
  at once come as one e-mail. Who reads them in dendronotes in time gets no e-mail. Both
  can be turned off under *E-mail notifications* in the profile.
- *Tasks due soon or overdue* (off until you turn it on) sends one e-mail each morning at 7:00
  in your time zone, taken from the browser when you turn it on (the profile offers to switch
  when the browser's differs later). It lists the open tasks with a date in the somas where you
  may change notes that are overdue or due within the next 3 days, overdue first. Each task
  comes once when it gets close and once more when its day has passed; a new date counts
  anew. A morning with nothing new sends nothing.
- Security notices always come: when your password was changed (by you, an admin or a
  reset link), when two-factor sign-in was turned on or off or got new recovery codes, when
  an API token was created for you, and when your e-mail address was changed (to the old
  address).
- *Forgot password?* on the sign-in page sends a link to set a new password to the address
  of your account. It works once and for one hour; afterwards all your sessions end. Only
  accounts that sign in with a password of their own in dendronotes get one (not single
  sign-on or directory accounts).

### Admin Area

The person with a gear at the bottom of the sidebar, for admins only:

- *Users*: create accounts, change role, disable, set a new password, sign out everywhere,
  turn off two-factor sign-in (for someone who lost the phone and the recovery codes; the
  account gets an e-mail about it), delete. A deleted account's somas go to an account you
  choose or to the trash. The last admin can be neither demoted, disabled nor deleted. With
  e-mail configured, *Send a welcome e-mail* tells a new account its user name; leave the
  password empty and the e-mail carries a link (valid for 7 days) to choose one.
- *Groups*: create, rename and delete groups and choose their members. The group
  *Everyone* is built in and contains every account, also future ones; share a soma with it
  to open it to the whole server. Groups taken over from Active Directory are marked as such;
  their name and members come from the directory (see [authentication](authentication.md)).
- *Somas*: every soma with owner, members, groups, size and folder; create a soma for any
  account (optionally shared with a group right away, for example *Everyone*), hand a soma
  to another owner or delete it.
- *Banners*: announcements such as updates or maintenance. Each banner has a short text
  (Markdown: **bold**, _italic_, `code` and links), a kind (info, warning, critical), where
  it shows (in the app, on the sign-in page or both), for whom (everyone, the admins or a
  group; the sign-in page shows only banners for everyone), whether people can close it, and
  an optional time window. Banners appear at the top of the app at once, also in open tabs.
  A closed banner stays closed for the account on all devices (on the sign-in page: in that
  browser) until you change its text. *Send as e-mail* on a banner starts a broadcast with
  its text.
- *Broadcasts* (with e-mail configured): messages by e-mail to everyone or to the groups and
  people you choose. Write a subject and a text (the same Markdown as in banners, a blank line
  starts a new paragraph); the dialog shows a preview, how many people it reaches and who has
  no e-mail address. Everyone gets a message of their own and does not see the others.
  Disabled accounts get none. The list shows what was sent to whom and how many messages are
  still waiting or could not be delivered.
- *Icons*: the icon library for everyone, filled with single pictures or ZIP packs and
  arranged in sections like a soma's.
- *Sessions*: who is signed in from where; end single sessions.
- *Server*: version, uptime, storage, open somas, a backup download, whether the OpenID
  Connect provider and the directory are reachable, the e-mail relay with waiting messages,
  the last error and a test e-mail, and the effective configuration (secrets show only
  whether they are set). At its top you switch the **tutorials** off for everyone, for example
  when your team has instructions of its own.
- With `DENDRONOTES_SIGNUP=true` people create accounts themselves from the sign-in page,
  for every address or only the e-mail domains in `DENDRONOTES_SIGNUP_DOMAINS`. Each account
  exists once its owner confirmed the address with the link from the e-mail, and it gets a
  first soma like any new account. *Server* shows both settings.
- *Audit log*: sign-ins (failed ones too), account and soma changes.

Disabling an account, setting its password or ending its sessions takes effect at once; open
browser tabs notice within 25 seconds.

## Settings and colors

**Settings** (the gear at the bottom of the sidebar, or ⌘, / Ctrl+,) has two kinds of settings.
Your own are kept in this browser, so each device can have others:

- **Editor**: live preview, Vim key bindings, and the font of your notes (sans or serif).
- **Appearance**: theme and color, see below.
- **Files**: whether renaming and moving updates the synapses, embeds and links in other notes.
- **Quick capture**: the soma and the note that take what you share, see
  [quick capture](#quick-capture-and-offline-reading).

Those of the soma are the same for everyone in it and kept on the server. Everyone with full
access changes them, also through *Soma settings …* in the menu of the soma:

- **Tasks and calendar**: whether the soma shows them, see
  [tasks and calendar](#tasks-and-calendar).
- **Daily notes and templates**: folders, name format and template, see
  [templates and daily notes](#templates-and-daily-notes).

### Themes and colors

The **theme** is light, dark, or whatever your system says. **OLED** is a dark theme for screens
that switch black pixels off: every ground is pure black, and what stays in one place, like the row
of the open note, is dim. As the choice belongs to the browser, your phone can use OLED while your
computer follows the system.

Dendrites grow beside your notes and sway a little. They stay when you open another note; now and
then one of their boughs draws back and grows anew in another shape, each in its own time. Some of
their ends carry a synapse; every few seconds one fires, and its impulse runs down to the trunk.
They are only a picture and say nothing about your notes. You choose their **color**, and with it
the color of the whole app, in every theme:

| Color | Twigs | Synapses |
|---|---|---|
| **Ink** (the default, black on white) | green | rose |
| **Pink** | warm orange | pink |
| **Orange** | golden | red |
| **Yellow** | olive | amber |
| **Green** | green | golden |
| **Teal** | blue green | coral |
| **Blue** | green | blue |
| **Violet** | green | lilac |

They answer you, softly: writing lets them grow a little faster, saving fires two of their
synapses, and the twigs around your mouse take on color. Small impulses also keep running along
the lines between a note and its synapses; none goes to a note that is not written yet.

Behind the text all of it is barely visible, around your mouse a little more, and every color is
chosen so that the text stays readable on it. It rests while the window is hidden and after two
minutes without you. Where the system asks for reduced motion, you see a still picture instead.

## Keyboard shortcuts

| Shortcut         | Action                         |
|------------------|--------------------------------|
| ⌘K / Ctrl+K (or ⌘O / Ctrl+O) | Quick switcher: find or create a note (Shift+Enter creates), go to a place  |
| ⌘⇧D / Ctrl+Shift+D | Today's daily note (created when you write) |
| ⌘⇧F / Ctrl+Shift+F | Search notes                 |
| ⌘⇧G / Ctrl+Shift+G | Graph (again: back to the note) |
| ⌘E / Ctrl+E      | Switch between edit and read   |
| Escape           | Close the sidebar that lies over the note; on phones, back to the note |
| ⌘S / Ctrl+S      | Save now                       |
| ⌘, / Ctrl+,      | Settings                       |

### In the large view of a drawing

| Keys | Action |
|------|--------|
| + and - | Closer, further away |
| 0 | The whole drawing |
| Arrow keys | Move the drawing |
| Escape | Close |

### In the drawing editor

| Keys | Action |
|------|--------|
| V, H (or hold Space) | Select; move the canvas |
| R, O, D | Rectangle, ellipse, diamond |
| L, A, P | Line, arrow, pen |
| T, F, I | Text, frame, icons |
| G | Grid |
| ⌘Z / ⇧⌘Z | Undo, redo |
| ⌘C / ⌘V, ⌘D | Copy and paste (also between drawings), duplicate |
| Alt-drag | Move a copy |
| Shift while drawing, resizing or turning | Keep proportions, steps of 15° |
| Arrow keys (with ⇧) | Nudge (by 10) |
| Enter, Delete | Edit the text; remove |
| ⌘] / ⌘[ (with ⇧) | Forward, backward (to the front, to the back) |
| ⌘G / ⇧⌘G | Group, ungroup |
| ⇧⌘L | Lock or unlock |
| ⌘⌥G | Put the selection in a new frame |
| ⌥A, ⌥H, ⌥D | Align left edges, centers, right edges |
| ⌥W, ⌥V, ⌥S | Align top edges, middles, bottom edges |
| ⌥⇧H, ⌥⇧V | Distribute horizontally, vertically |
| ⇧1, ⌘ + scroll or pinch | Fit the drawing; zoom |
| Escape | Put the tool back, drop the selection; leave the full screen |

On Windows and Linux, Ctrl takes the place of ⌘ and Alt the place of ⌥.
