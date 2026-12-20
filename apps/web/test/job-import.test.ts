import { expect, it, vi } from "vitest";
import { importJobPosting } from "../src/server/import-job";
import { parseJobPosting } from "../src/server/job-posting";

const direct = "https://jobs.ashbyhq.com/river/engineering";
const page = (html: string) =>
  new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
const markup = `<title>Job Application for Software Engineer at Orchard &amp; Co.</title>
  <h1>Software Engineer</h1><div class="job__location">Austin, TX</div>
  <div class="job__description body"><p>Build <b>apps</b> &amp; APIs.</p>
  <ul><li><p>Write tests</p></li><li>Review code</li></ul><script>ignored()</script></div>
  <form>Apply here</form>`;

it("extracts a structured posting in a graph and preserves remote eligibility and list text", () => {
  const entry = {
    "@type": ["JobPosting"],
    title: "Engineer",
    hiringOrganization: { name: "River" },
    jobLocationType: "TELECOMMUTE",
    applicantLocationRequirements: [{ name: "Canada" }, { name: "US" }],
    description: "<h2>Role</h2><p>Build &amp; ship.</p><ul><li>Own releases</li></ul>",
  };
  expect(
    parseJobPosting(`<script type="application/ld+json">invalid</script>
    <script type="application/ld+json">${JSON.stringify({ "@graph": [{ "@type": "Organization" }, entry] })}</script>`),
  ).toEqual({
    details: { role: "Engineer", company: "River", location: "Remote · Canada · US" },
    description: "Role\nBuild & ship.\n• Own releases",
  });
});

it("handles multiple addresses and missing region values on hosted boards", () => {
  const entry = {
    "@type": "JobPosting",
    title: "Engineer",
    description: "Develop tools.",
    jobLocation: [
      {
        address: { addressLocality: "Boston", addressRegion: "MA", addressCountry: { name: "US" } },
      },
      { address: { addressLocality: "London", addressRegion: null, addressCountry: null } },
    ],
  };
  expect(
    parseJobPosting(`<script type="application/ld+json">${JSON.stringify([entry])}</script>`)
      .details.location,
  ).toBe("Boston, MA, US · London");
});

it("reads Greenhouse markup after a board redirect without importing application forms or scripts", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.redirect("https://job-boards.greenhouse.io/river/jobs/1"))
    .mockResolvedValueOnce(page(markup));
  expect(
    await importJobPosting("https://boards.greenhouse.io/river/jobs/1#apply", request),
  ).toEqual({
    details: { role: "Software Engineer", company: "Orchard & Co.", location: "Austin, TX" },
    description: "Build apps & APIs.\n• Write tests\n• Review code",
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledWith(
    "https://boards.greenhouse.io/river/jobs/1",
    expect.objectContaining({ redirect: "manual" }),
  );
});

it("checks the board and transport before each request", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.redirect("https://localhost/private"));
  for (const url of [
    "http://jobs.lever.co/river",
    "https://jobs.lever.co.example.com/x",
    "https://user@jobs.lever.co/posting",
    "https://localhost:3000/x",
    "https://jobs.lever.co:8443/",
    "file:///test",
  ]) {
    await expect(importJobPosting(url, request)).rejects.toMatchObject({ code: "InvalidInput" });
  }
  expect(request).not.toHaveBeenCalled();
  await expect(importJobPosting(direct, request)).rejects.toMatchObject({ code: "InvalidInput" });
  expect(request).toHaveBeenCalledTimes(1);
});

it("rejects blocked, oversized, and unreadable pages instead of returning a bogus job", async () => {
  for (const response of [
    new Response(null, { status: 403 }),
    page("<h1>Sign in</h1>"),
    page("x".repeat(1500001)),
    Response.json({}),
  ]) {
    await expect(importJobPosting(direct, async () => response)).rejects.toThrow(/paste/i);
  }
});

it("uses the job selected in a search link rather than importing the entire result list", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(page(markup));
  await importJobPosting(
    "https://www.linkedin.com/jobs/search/?currentJobId=12345&tracking=abc",
    request,
  );
  expect(request).toHaveBeenCalledWith(
    "https://www.linkedin.com/jobs/view/12345/",
    expect.anything(),
  );
});
