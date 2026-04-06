# Crate Hackers Cockpit - Setup Guide

Hey team! This is how you get the cockpit running on your computer.

## What You Need First

1. A Mac or PC with a terminal (Terminal app on Mac, or Command Prompt on Windows)
2. Node.js installed (version 18 or higher)
3. A GitHub account that has access to the repo

## Step 1: Install Claude Code

Open your terminal and paste this:

```
npm install -g @anthropic-ai/claude-code
```

Then run it:

```
claude
```

It'll ask you to log in. Do that.

## Step 2: Clone the Repo

In your terminal:

```
git clone https://github.com/thecratehackers/cockpit.git
cd cockpit
```

## Step 3: Get the .env File

Ask Aaron for the `.env` file. It has all the passwords and API keys.
Put it in the `cockpit` folder (the root of the project).

**Do NOT commit this file to GitHub. It has secrets in it.**

## Step 4: Install Everything

```
npm install
npx prisma generate
```

## Step 5: Run the App

```
npm run dev
```

Then open your browser to: **http://localhost:3000**

Log in with your email and password. If you don't have an account, ask Aaron to create one for you.

## How to Upload Metricool Data

1. Go to **http://localhost:3000/admin/uploads**
2. Drag and drop your Metricool PDF into the box
3. Wait a few seconds
4. Go back to the dashboard - your social media numbers will be there

Every time you upload a new PDF, the system remembers the old one. This is how we track growth over time.

## How to Make Changes with Claude

1. Open your terminal
2. Navigate to the cockpit folder: `cd cockpit`
3. Type: `claude`
4. Tell Claude what you want in plain English, like:
   - "Add a widget for our TikTok followers"
   - "Change the color of the revenue number to gold"
   - "Make the social media section bigger"

Claude will make the changes for you. When you're done:

```
git add .
git commit -m "describe what you changed"
git push
```

## Working Together Without Stepping on Each Other

Before you start working, create your own branch:

```
git checkout -b dom/my-feature-name
```

When you're done and want to merge your changes:

```
git push -u origin dom/my-feature-name
```

Then ask Aaron to review and merge it on GitHub.

## Quick Reference

| What | Where |
|------|-------|
| Dashboard | http://localhost:3000/dashboard |
| Upload data | http://localhost:3000/admin/uploads |
| Manage users | http://localhost:3000/admin/users |
| Customer journeys | http://localhost:3000/journeys |

## Need Help?

- Ask Claude! Just type `claude` in your terminal and ask.
- If something breaks, tell Claude: "Something broke, here's the error: [paste error]"
- If you're stuck, ask Aaron.
