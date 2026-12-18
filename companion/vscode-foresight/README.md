# Foresight VS Code Companion

Authorized local C++ companion for capturing both failed (`WA`/`TLE`/`RE`) and accepted (`AC`) attempts on platforms without official automated APIs (such as LeetCode, GeeksforGeeks, HackerRank, and CodeChef).

## Usage
1. Add a comment at the top of your `.cpp` practice file:
   ```cpp
   // Problem: https://leetcode.com/problems/two-sum/
   ```
2. Run **Foresight: Sign In** once from the VS Code Command Palette (`Ctrl+Shift+P`).
3. Press **`Ctrl+Alt+F`** (`Foresight: Snapshot & Analyze Current C++ Attempt`) and pick the verdict (`WA`, `TLE`, `AC`, etc.).
4. Your snapshot syncs idempotently to Foresight's `/api/submissions/sync-capture/` endpoint and runs C++ static analysis automatically (assistance is disabled automatically if `// Contest: true` is present).
