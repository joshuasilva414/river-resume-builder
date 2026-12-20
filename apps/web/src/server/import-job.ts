import { ApplicationError } from "@river/domain";
import { parseJobPosting } from "./job-posting";

// Every hop must stay on a known public job board, including in local Worker previews.
const boards = new Set([
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "boards.eu.greenhouse.io",
  "job-boards.eu.greenhouse.io",
  "jobs.ashbyhq.com",
  "jobs.lever.co",
  "jobs.eu.lever.co",
  "jobs.smartrecruiters.com",
  "apply.workable.com",
  "jobs.jobvite.com",
  "jobs.breezy.hr",
  "jobs.personio.com",
  "jobs.workable.com",
  "jobs.teamtailor.com",
  "jobs.recruitee.com",
  "careers.smartrecruiters.com",
  "jobs.jobscore.com",
  "jobs.gem.com",
  "jobs.workatastartup.com",
  "www.ycombinator.com",
  "linkedin.com",
  "www.linkedin.com",
  "indeed.com",
  "www.indeed.com",
  "www.builtin.com",
  "builtin.com",
  "wellfound.com",
  "www.welcometothejungle.com",
  "jobs.apple.com",
  "www.amazon.jobs",
  "amazon.jobs",
  "careers.microsoft.com",
  "careers.google.com",
]);
const hostedBoards = [
  "myworkdayjobs.com",
  "jobs.personio.de",
  "jobs.personio.com",
  "recruitee.com",
  "breezy.hr",
  "teamtailor.com",
  "applytojob.com",
];

const careersPaths = new Map([
  ["www.google.com", "/about/careers/"],
  ["stripe.com", "/jobs/"],
  ["openai.com", "/careers/"],
]);

function postingURL(input: string, base?: URL) {
  const url = URL.parse(input, base);
  if (
    url?.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.href.length > 2048
  )
    throw new ApplicationError({
      code: "InvalidInput",
      message: "Enter a public HTTPS posting link without credentials or a custom port.",
    });
  const path = careersPaths.get(url.hostname);
  if (
    !boards.has(url.hostname) &&
    !(path && url.pathname.startsWith(path)) &&
    !hostedBoards.some((domain) => url.hostname.endsWith(`.${domain}`))
  )
    throw new ApplicationError({
      code: "InvalidInput",
      message:
        "River can’t import from this site yet. Try the job board’s direct link or paste the description below.",
    });
  // Links copied from a search page may carry the selected posting in the query.
  if (url.hostname === "www.linkedin.com" || url.hostname === "linkedin.com") {
    const id = url.searchParams.get("currentJobId");
    if (id && /^\d+$/.test(id)) url.pathname = `/jobs/view/${id}/`;
    if (url.pathname.startsWith("/jobs/view/")) url.search = "";
  }
  if (url.hostname === "www.indeed.com" || url.hostname === "indeed.com") {
    const id = url.searchParams.get("vjk") ?? url.searchParams.get("jk");
    if (id && /^[a-zA-Z0-9]+$/.test(id)) {
      url.pathname = "/viewjob";
      url.search = `?jk=${id}`;
    }
  }
  url.hash = "";
  return url;
}

const maxBytes = 1500000;
async function readPage(response: Response) {
  const oversized = new ApplicationError({
    code: "InvalidInput",
    message: "The posting page is too large. Paste the job description below.",
  });
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw oversized;
  }
  const reader = response.body?.getReader();
  if (!reader) throw Error("Missing posting");
  const decoder = new TextDecoder();
  let length = 0,
    html = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return html + decoder.decode();
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw oversized;
      }
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function importJobPosting(input: string, request: typeof fetch = fetch) {
  let url = postingURL(input);
  const signal = AbortSignal.timeout(10000);
  try {
    for (let hop = 0; hop <= 3; hop++) {
      const response = await request(url.href, {
        redirect: "manual",
        signal,
        headers: { Accept: "text/html,application/xhtml+xml" },
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        const next = response.headers.get("location");
        if (!next) break;
        url = postingURL(next, url);
        continue;
      }
      if (
        !response.ok ||
        !/^(text\/html|application\/xhtml\+xml)(;|$)/i.test(
          response.headers.get("content-type") ?? "",
        )
      ) {
        await response.body?.cancel();
        break;
      }
      return parseJobPosting(await readPage(response));
    }
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
  }
  throw new ApplicationError({
    code: "Unavailable",
    message: signal.aborted
      ? "The job board took too long. Try again or paste the description below."
      : "River couldn’t read this posting. It may be closed or require sign-in. Paste the description below.",
  });
}
