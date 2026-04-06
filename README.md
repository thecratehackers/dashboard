# dashboard

Company metrics dashboard (migrated from Cockpit in `Documents/cockpit`). Next.js application with TypeScript.

## Tech Stack

- **Framework:** Next.js 14 with App Router
- **Language:** TypeScript
- **Database:** Prisma + SQLite (production: PostgreSQL)
- **Auth:** NextAuth.js
- **Styling:** TailwindCSS v4
- **Deployment:** Laravel Forge (Node.js site)

## Quick Start

```bash
# Install dependencies
npm install

# Setup database
npx prisma db push

# Start development server
npm run dev

# Open http://localhost:3000
```

## Deployment to Laravel Forge

1. **Create GitHub repository:**
```bash
git remote add origin https://github.com/glenn-frank/cockpit.git
git push -u origin main
```

2. **On Laravel Forge:**
- Create new site (Node.js)
- Repository: glenn-frank/cockpit
- Build command: `npm install && npm run build`
- Start command: `npm start`
- Port: 3000

3. **Environment variables (Forge):**
```bash
DATABASE_URL="postgresql://user:pass@localhost:5432/dbname"
NEXTAUTH_SECRET="generate-with-openssl-rand-base64-32"
NEXTAUTH_URL="https://your-domain.com"
```

## AI Agent Integration (Cursor)

This project includes dependency management rules in `.cursorrules`.

### Connect to Linear MCP Server:

```bash
# Start MCP server
cd ~/Documents/apps/linearadmin
npm run mcp:server
```

Configure Cursor (Settings → MCP), then reload window.

### Available Commands:

```
"Create an issue for this bug"
"What can I work on next?"
"Check if issue #123 has blockers"
"Add Backend label to issue #456"
```

The AI agent will:
- ✅ Check blockers before starting work
- ✅ Search for duplicates before creating
- ✅ Create issues with proper dependencies
- ✅ Auto-add repo label: glenn-frank/[team-name]

## Default Credentials

Email: `test@example.com`
Password: `password`

## Project Structure

```
cockpit/
├── src/
│   ├── app/
│   │   ├── api/         # API routes
│   │   ├── login/       # Auth pages
│   │   ├── dashboard/   # Protected pages
│   │   └── page.tsx     # Home
│   └── components/      # React components
├── prisma/
│   └── schema.prisma    # Database schema
├── lib/
│   └── prisma.ts        # Prisma client
├── .cursorrules         # AI agent rules
└── auth.ts              # NextAuth config
```

## Development

```bash
npm run dev      # Start dev server
npm run build    # Build for production
npm start        # Start production server
npx prisma studio # Database GUI
```

---

**Built with AI-first architecture - optimized for Cursor agents!** 🤖
