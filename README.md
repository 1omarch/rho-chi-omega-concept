# Rho Chi Omega Chapter website

The public website and members-only portal for the Rho Chi Omega Chapter of Alpha Kappa Alpha Sorority, Incorporated®.
It is a **preview awaiting chapter approval**. The chapter's official site is still [aka-rco.org](https://www.aka-rco.org/).

## How it is put together

| Part | What it does |
|---|---|
| The files here (HTML, CSS, JavaScript) | Every page. No build step. Published with GitHub Pages. |
| Supabase | Sign-in, the roster, all members-only information and files. |
| `supabase/` | Database setup files, run by hand in the Supabase SQL Editor. |
| `tools/` | Version stamping and the nightly clean-up of expired flyers. |

## One rule

Everything in this repository is public. Never add names lists, member photos, phone numbers, home addresses,
dues amounts or secret keys here. Those belong in Supabase, behind the sign-in.

## Working on it

```bash
python3 -m http.server 8000
```

After changing CSS or JavaScript, run `python3 tools/bump-version.py` before saving the change.

The full instructions are in the chapter's Website Handover Guide (kept privately, not in this repository).
