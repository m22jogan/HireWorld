"use client";

import type { User } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { browserClient } from "@/lib/supabaseBrowser";
import type { Job } from "@/lib/types";

export interface SavedJob {
  id: string;
  company_id: string | null;
  external_id: string;
  company_name: string;
  title: string;
  location: string | null;
  url: string;
  created_at: string;
}
export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  remote_only: boolean;
  created_at: string;
}
export interface Resume {
  id: string;
  file_name: string;
  storage_path: string;
  size_bytes: number;
  created_at: string;
}

export const RESUME_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "application/msword": "Word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
};
export const RESUME_MAX_BYTES = 5 * 1024 * 1024;

const savedKey = (companyId: string | null, externalId: string) => `${companyId}|${externalId}`;

function useAccountState() {
  const db = browserClient();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);

  useEffect(() => {
    if (!db) return setReady(true);
    db.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setReady(true);
    });
    const { data: sub } = db.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, [db]);

  const refresh = useCallback(async () => {
    if (!db || !user) {
      setSavedJobs([]);
      setSearches([]);
      setResumes([]);
      return;
    }
    const [j, s, r] = await Promise.all([
      db.from("saved_jobs").select("*").order("created_at", { ascending: false }),
      db.from("saved_searches").select("*").order("created_at", { ascending: false }),
      db.from("resumes").select("*").order("created_at", { ascending: false }),
    ]);
    setSavedJobs((j.data as SavedJob[]) ?? []);
    setSearches((s.data as SavedSearch[]) ?? []);
    setResumes((r.data as Resume[]) ?? []);
  }, [db, user]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const signIn = useCallback(() => {
    if (!db) return;
    const next = window.location.pathname + window.location.search;
    db.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
  }, [db]);

  const signOut = useCallback(async () => {
    await db?.auth.signOut();
    setUser(null);
  }, [db]);

  const savedSet = useMemo(() => new Set(savedJobs.map((j) => savedKey(j.company_id, j.external_id))), [savedJobs]);
  const isSaved = useCallback((job: Pick<Job, "company_id" | "external_id">) => savedSet.has(savedKey(job.company_id, job.external_id)), [savedSet]);

  const toggleSaveJob = useCallback(
    async (job: Job, companyName: string) => {
      if (!db || !user) return signIn();
      const existing = savedJobs.find((s) => s.company_id === job.company_id && s.external_id === job.external_id);
      if (existing) {
        setSavedJobs((l) => l.filter((s) => s.id !== existing.id));
        await db.from("saved_jobs").delete().eq("id", existing.id);
      } else {
        const { data } = await db
          .from("saved_jobs")
          .insert({
            company_id: job.company_id,
            external_id: job.external_id,
            company_name: companyName,
            title: job.title,
            location: job.location,
            url: job.url,
          })
          .select("*")
          .single();
        if (data) setSavedJobs((l) => [data as SavedJob, ...l]);
      }
    },
    [db, user, savedJobs, signIn]
  );

  const removeSavedJob = useCallback(
    async (id: string) => {
      setSavedJobs((l) => l.filter((s) => s.id !== id));
      await db?.from("saved_jobs").delete().eq("id", id);
    },
    [db]
  );

  const saveSearch = useCallback(
    async (query: string, remoteOnly: boolean) => {
      if (!db || !user) return signIn();
      const name = [query.trim() || "All roles", remoteOnly ? "(remote)" : ""].filter(Boolean).join(" ");
      const { data, error } = await db
        .from("saved_searches")
        .insert({ name, query: query.trim(), remote_only: remoteOnly })
        .select("*")
        .single();
      if (error) throw error;
      setSearches((l) => [data as SavedSearch, ...l]);
    },
    [db, user, signIn]
  );

  const deleteSearch = useCallback(
    async (id: string) => {
      setSearches((l) => l.filter((s) => s.id !== id));
      await db?.from("saved_searches").delete().eq("id", id);
    },
    [db]
  );

  const uploadResume = useCallback(
    async (file: File) => {
      if (!db || !user) return signIn();
      if (!RESUME_TYPES[file.type]) throw new Error("Please upload a PDF or Word document.");
      if (file.size > RESUME_MAX_BYTES) throw new Error("Resumes can be up to 5 MB.");
      const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(-100);
      // Files live under the user's own folder; storage rules only allow that folder.
      const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
      const up = await db.storage.from("resumes").upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw up.error;
      const { data, error } = await db
        .from("resumes")
        .insert({ file_name: file.name.slice(0, 200), storage_path: path, size_bytes: file.size, content_type: file.type })
        .select("*")
        .single();
      if (error) {
        await db.storage.from("resumes").remove([path]);
        throw error;
      }
      setResumes((l) => [data as Resume, ...l]);
    },
    [db, user, signIn]
  );

  const openResume = useCallback(
    async (r: Resume) => {
      if (!db) return;
      // Short-lived link: the bucket itself is private.
      const { data, error } = await db.storage.from("resumes").createSignedUrl(r.storage_path, 60);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener");
    },
    [db]
  );

  const deleteResume = useCallback(
    async (r: Resume) => {
      if (!db) return;
      setResumes((l) => l.filter((x) => x.id !== r.id));
      await db.storage.from("resumes").remove([r.storage_path]);
      await db.from("resumes").delete().eq("id", r.id);
    },
    [db]
  );

  return {
    enabled: Boolean(db),
    ready,
    user,
    signIn,
    signOut,
    savedJobs,
    isSaved,
    toggleSaveJob,
    removeSavedJob,
    searches,
    saveSearch,
    deleteSearch,
    resumes,
    uploadResume,
    openResume,
    deleteResume,
  };
}

type Account = ReturnType<typeof useAccountState>;
const AccountContext = createContext<Account | null>(null);

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const value = useAccountState();
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): Account {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error("useAccount must be used inside <AccountProvider>");
  return ctx;
}
