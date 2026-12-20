import { account } from "./pages/account";
import type { Guide } from "./shared";

export const guides = [
  {
    slug: "quick-start",
    title: "Build your first résumé",
    description: "Move from candidate facts to a tailored résumé and a retained PDF.",
    group: "Tutorials",
    sections: [
      {
        id: "facts",
        title: "Start with facts or write directly",
        body: (
          <p>
            Add information in Fact Bank, or import a document and edit the proposed facts before
            saving. Facts can belong to an employer, project, education, profile, or custom context.
            You can also start writing directly in a résumé.
          </p>
        ),
      },
      {
        id: "template",
        title: "Choose a visual template",
        body: (
          <p>
            Open Résumés and select New résumé. Enter a name and choose a template. If you have no
            templates, River adds the Editorial starter. To tailor your résumé to a saved posting,
            open it in Job targets and select Create résumé.
          </p>
        ),
      },
      {
        id: "draft",
        title: "Start with saved content",
        body: (
          <p>
            With no block selected, choose Suggest a draft in Saved content. River uses your
            library, facts, and any linked job to suggest entries for empty standard sections.
            Choose contact details, a summary, entries, and skills. Expand an entry’s bullet count
            to choose individual bullets. Check the PDF and select Use draft. You can undo the
            entire addition in one step. This runs locally without AI. For custom sections, insert
            items from Library or Facts and review the field matches.
          </p>
        ),
      },
      {
        id: "edit",
        title: "Fill the document",
        body: (
          <p>
            Click an empty field to start typing. Double-click existing text to edit it in place.
            Use the floating controls to format text or edit a link. Press Tab to move to the next
            field or Escape to finish. Use the plus buttons to add an entry. Inside a bullet or
            skill, press Enter to split the item at your cursor. Press Backspace on an empty item to
            return to the previous one. Shift+Enter adds a line within a bullet.
          </p>
        ),
      },
      {
        id: "export",
        title: "Save and export",
        body: (
          <p>
            Open PDF preview to check page breaks. Choose Export PDF, then Save and download. To
            download the same file later, open Versions and downloads and select Saved PDFs.
          </p>
        ),
      },
    ],
  },
  account,
  {
    slug: "facts",
    title: "Manage facts and reusable content",
    description:
      "Facts describe the candidate. Content stores independent wording and collections.",
    group: "How-to guides",
    sections: [
      {
        id: "model",
        title: "Facts, content, and copies",
        body: (
          <>
            <p>
              Supported values are prose, bullets, skills, dates, numbers, links, and booleans.
              Prose and bullets support bold, italic, and links. Dates can specify a year, month,
              full date, or Present.
            </p>
            <p>
              Saved facts are treated as factual. Optional source links record provenance. Creating
              content from facts or inserting content into a résumé copies the values. Later edits
              never silently update those copies.
            </p>
          </>
        ),
      },
      {
        id: "reuse",
        title: "Save any useful block",
        body: (
          <p>
            Save a bullet, skill, entry, or complete section to Content library. The editor also has
            explicit actions to save information back to Fact Bank. Neither action changes the
            original document.
          </p>
        ),
      },
      {
        id: "delete",
        title: "Delete and restore",
        body: (
          <p>
            Deleted facts, contexts, content, templates, and résumés appear in Trash. Move or delete
            a context's facts before deleting the context. Restore required contexts and sources
            before restoring facts that reference them.
          </p>
        ),
      },
    ],
  },
  {
    slug: "sources",
    title: "Import documents",
    description: "Extract text in the active browser and choose what to keep.",
    group: "How-to guides",
    sections: [
      {
        id: "formats",
        title: "Supported files",
        body: (
          <p>
            Import text-based PDF, DOCX, TXT, Markdown, or pasted text. Files can be up to 10 MiB
            and extracted source text up to 500,000 characters. Fact AI accepts up to 150,000
            characters. Split larger documents before requesting suggestions.
          </p>
        ),
      },
      {
        id: "preview",
        title: "Correct the import preview",
        body: (
          <p>
            Choose Bullets, Skills, or Text and select Preview lines to create one fact per nonempty
            line in your browser. Import up to 500 lines at once. You can also add facts manually or
            choose Propose facts with AI. Edit individual facts, assign a context to your selection,
            then select Add to Fact Bank. Clear the Sources checkbox to skip saving the original
            document and extracted text.
          </p>
        ),
      },
      {
        id: "empty",
        title: "Empty and scanned documents",
        body: (
          <p>
            If a PDF has no extractable text, paste the text to continue. River does not perform
            OCR. Agents must submit extracted text and may include original bytes; file-only
            headless extraction is unavailable.
          </p>
        ),
      },
    ],
  },
  {
    slug: "templates",
    title: "Design visual templates",
    description: "Define reusable structure and presentation separately from résumé values.",
    group: "How-to guides",
    sections: [
      {
        id: "structure",
        title: "Fields and repeating entries",
        body: (
          <p>
            Add custom sections such as Publications or Workshops. Give fields stable semantic keys
            and simple types. Groups can repeat. Define each entry layout once; the résumé decides
            how many entries to include.
          </p>
        ),
      },
      {
        id: "layout",
        title: "Layout and fixed text",
        body: (
          <p>
            Use rows, columns, widths, alignment, spacing, typography, and literal text. Prefixes
            and suffixes belong to the template. Separators appear only between populated values.
            Zero and false are real values. Removing a container unwraps its fields.
          </p>
        ),
      },
      {
        id: "changes",
        title: "Apply changes explicitly",
        body: (
          <p>
            A résumé keeps the template version captured when it was created. Use Apply layout
            changes to adopt updates. River matches compatible fields by key and type. Map unmatched
            fields explicitly. Unused values remain available. Applying a layout preserves entry
            counts and field values.
          </p>
        ),
      },
    ],
  },
  {
    slug: "editing",
    title: "Edit and arrange blocks",
    description: "Desktop controls for template and résumé editing.",
    group: "Reference",
    sections: [
      {
        id: "keyboard",
        title: "Selection and editing",
        body: (
          <p>
            Click to select a block. Click a selected field again, or press Enter or F2 to edit. Tab
            and Shift+Tab move between fields. Use Command or Control with B for bold, I for italic,
            and K for links. Alt+F10 focuses the floating controls. Escape finishes editing. While
            outside a field, press ? for the shortcut list. Focus mode hides both side panels.
          </p>
        ),
      },
      {
        id: "lists",
        title: "Write bullets and skills",
        body: (
          <p>
            Enter splits an item at the cursor. In a bullet, Shift+Enter starts a new line in the
            same item. Press Enter on a blank item to finish the list. Paste several lines into an
            empty bullet to create separate bullets. Skills also accept comma-separated lists. To
            replace an existing item with a list, select all its text before pasting.
          </p>
        ),
      },
      {
        id: "move",
        title: "Move within boundaries",
        body: (
          <p>
            Drag the block handle. A moving preview and blue insertion line show the target.
            Sections, entries, bullets, and skills move among their siblings. With the block
            selected on the page, use Alt+Up or Alt+Down to move it. Command+D or Control+D
            duplicates an entry or list item. Shift+click selects multiple blocks. Delete or
            Backspace removes a selection. In the template editor, use Select area to choose several
            fields at once.
          </p>
        ),
      },
      {
        id: "save",
        title: "Autosave and conflicts",
        body: (
          <p>
            Incomplete drafts autosave. To save immediately, press Command+S or Control+S. If
            another tab changes the same résumé, select Compare changes. Choose Save a separate copy
            to keep both drafts, or Use saved draft to load the other tab’s changes. Undo history
            lasts for the current editing session.
          </p>
        ),
      },
    ],
  },
  {
    slug: "export",
    title: "PDFs and saved versions",
    description: "Inspect actual pagination and retain exact generated files.",
    group: "How-to guides",
    sections: [
      {
        id: "preview",
        title: "Canvas and PDF preview",
        body: (
          <p>
            Choose Page fit below the résumé to see the actual page count while editing. Click a
            page to find its first field. The count updates when you pause typing. Select a field on
            the canvas, then open PDF preview to see where it prints. Use the arrow keys to turn
            pages. Choose Links to review the addresses embedded in the PDF. Select words within one
            field and choose Edit to return to those words. If the PDF text check fails, use the
            Edit button when available to locate the affected text.
          </p>
        ),
      },
      {
        id: "history",
        title: "Immutable versions and exports",
        body: (
          <p>
            In Versions and downloads, name a version and select Save version. Choose Compare to
            check the differences before restoring it as a new draft revision. When you export,
            River checks the PDF text and reading order and saves the exact file you download. If
            the upload fails, reopen Export PDF in the same tab and choose Retry PDF upload. The
            retry uses the original file, even if you edited the draft afterward.
          </p>
        ),
      },
      {
        id: "limits",
        title: "Warnings and failures",
        body: (
          <p>
            Missing values and layout warnings do not block export. Rendering failures or detected
            text loss prevent successful export. Optional scoring failures never block export. On
            smaller screens, open Versions and downloads to download a saved PDF. Use a
            desktop-sized screen to edit.
          </p>
        ),
      },
    ],
  },
  {
    slug: "scoring",
    title: "Suggestions and scorecards",
    description: "Optional feedback on wording and submitted text.",
    group: "How-to guides",
    sections: [
      {
        id: "suggestions",
        title: "Request a suggestion",
        body: (
          <p>
            Select a block and choose Suggestions. Find library alternatives checks your saved
            content without an AI call. For AI wording, use Include facts to search by value or
            context. Job picks appear first. Choose Suggest wording to send the block, linked job,
            and any facts you checked. Preview the change before applying it. You can undo it in one
            step. Changing the block or job invalidates the preview.
          </p>
        ),
      },
      {
        id: "score",
        title: "Résumé and template scores",
        body: (
          <p>
            Open Scorecard to check the PDF text and job description against the scoring limits. Use
            Job target to link a job to your résumé. If you edit a posting, select Refresh from job
            to update the résumé’s copy. Template scoring uses three editable fictional résumé and
            job pairs. Fill or map custom fields and review each sample first. Fictional samples
            never enter Fact Bank.
          </p>
        ),
      },
      {
        id: "meaning",
        title: "What the scores cover",
        body: (
          <p>
            Scorecards assess submitted text, not PDF appearance or factual verification. River
            retains inputs, provider metadata and results. Failed requests leave saving and export
            available. Quotas and input limits are shown before submission.
          </p>
        ),
      },
    ],
  },
  {
    slug: "workspace-reference",
    title: "Workspace access and limits",
    description: "Accounts, settings, jobs and previous material.",
    group: "Reference",
    sections: [
      {
        id: "access",
        title: "Private workspace",
        body: (
          <p>
            Your records, versions, originals, and PDFs are scoped to your account. Agent
            credentials grant only their listed permissions. AI connections and selected defaults
            are managed in Settings. Content AI uses your connection; scorecards use River's
            separate scoring provider.
          </p>
        ),
      },
      {
        id: "jobs",
        title: "Job targets",
        body: (
          <p>
            Choose Add job target, paste a direct HTTPS posting link and select Import from URL.
            River reads public job data from supported boards including Ashby, Greenhouse and Lever.
            Review the role, company, location and description before saving. If the site requires a
            login or blocks imports, enter the details manually. River ranks facts locally as you
            edit the role and description. Expand repeated entries to choose the right context.
            After saving, you can choose Refine with AI to send the posting and up to 30 distinct
            local matches to your default AI provider. You control which facts are selected. Use
            Selected to review your choices. In the résumé editor, open Facts and choose Job picks
            to find those facts. Choose a section, select facts, and review the field mapping before
            you insert them. Later changes to the job or its facts leave the résumé’s copies intact.
          </p>
        ),
      },
      {
        id: "archive",
        title: "Previous workspace",
        body: (
          <p>
            The clean cutover preserves old evidence, content, templates, résumés, versions, and
            retained file manifests in a read-only archive. Existing accounts, settings, sources and
            job targets remain. Old templates are not converted or re-rendered. Expired temporary
            previews remain unavailable.
          </p>
        ),
      },
    ],
  },
  {
    slug: "troubleshooting",
    title: "Recover interrupted work",
    description: "Resolve import, save, rendering and provider failures.",
    group: "Reference",
    sections: [
      {
        id: "save",
        title: "Draft did not save",
        body: (
          <p>
            Keep the tab open and read the save state. Retry when the connection returns. For
            conflicts, compare the current saved revision or save a separate copy. Browser storage
            is a recovery aid; a visible storage warning means that fallback is unavailable.
          </p>
        ),
      },
      {
        id: "pdf",
        title: "PDF could not be exported",
        body: (
          <p>
            Check the rendering or text-loss message and correct the affected fields. Inspect the
            actual PDF preview. If upload failed after generation, retry the retained export input.
            Do not close the panel until upload completes.
          </p>
        ),
      },
      {
        id: "ai",
        title: "AI or scoring failed",
        body: (
          <p>
            Check the saved AI connection and selected model in Settings. Provider failures and
            quota limits do not prevent manual editing, saving, or PDF export. Request a new
            suggestion if the target or job changed.
          </p>
        ),
      },
    ],
  },
] as const satisfies readonly Guide[];
export type GuideSlug = (typeof guides)[number]["slug"];
