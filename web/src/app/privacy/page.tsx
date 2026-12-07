import type { Metadata } from "next";
import { Brand } from "@/components/brand";
import { APP_NAME } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <Brand />
      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Privacy</h1>
      <p className="mt-2 text-sm text-faint">Draft — to be reviewed before public launch.</p>
      <div className="mt-8 space-y-5 text-[15px] leading-relaxed text-muted">
        <p>{APP_NAME} stores only what you give it: your account email and name, the links you save (LinkedIn posts or other web pages), the short link a link was saved from, and the titles, descriptions, notes, tags and collections you create.</p>
        <p>We do not fetch, scrape, or store the content of LinkedIn posts or other pages. When you save a short link (bit.ly, lnkd.in and similar), our server asks the link service where it redirects to and reads only that redirect; the destination page is not requested. On linkedin.com, the browser extension reads only the ID of the post you right-click, and only when you choose Save to Postshelf; it never reads post text. When you click the extension on another website, it uses that tab&apos;s title and icon to show a preview and suggest a title; the title is stored only if you save it. We never ask for your LinkedIn password, never read LinkedIn cookies, and do not use LinkedIn&apos;s private APIs.</p>
        <p>Your library is private to your account. Access is enforced by row-level security in our database, not only by the app.</p>
        <p>If you share a collection, the people you invite, or anyone with its link if you turn the link on, can see the collection&apos;s name and description, your display name, and the links, titles, descriptions, authors, dates and tags of its posts that aren&apos;t archived. Your notes are never shared. You can turn the link off or remove people at any time.</p>
        <p>Workspaces are shared libraries. Everything in a workspace, including notes on its posts, is visible to its members, and members can see each other&apos;s email addresses. Your personal library is never visible to workspace members. If you delete your account, workspaces you own are deleted; posts you added to other people&apos;s workspaces stay there.</p>
        <p>You can delete any post, collection or tag at any time, export all your data, and delete your account from Settings.</p>
        <p>{APP_NAME} is an independent product and is not affiliated with, endorsed by, or sponsored by LinkedIn Corporation.</p>
      </div>
    </div>
  );
}
