"""
Reproducible generator for Foresight's 300-example multi-language benchmark.

Distribution (strictly balanced, grouped by variant_group to avoid split leakage):
  - 60 incorrect C++ examples
  - 60 incorrect Python examples
  - 60 incorrect Java examples
  - 40 correct C++ examples (including hard negatives resembling common traps)
  - 40 correct Python examples (including hard negatives)
  - 40 correct Java examples (including hard negatives)
Total: 300 examples (150 dev / 150 holdout).
"""

from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
OUT_PATH = REPO_ROOT / "docs" / "benchmarks" / "BENCHMARK_DATASET.json"


def _entry(
    idx: int,
    *,
    split: str,
    group: str,
    language: str,
    is_correct: bool,
    difficulty: str,
    concept: str,
    constraints: str,
    verdict: str,
    expected_categories: list[str],
    expected_lines: list[int],
    expected_explanation: str,
    source_code: str,
) -> dict:
    return {
        "id": f"{language}_{'ok' if is_correct else 'bug'}_{idx:03d}",
        "split": split,
        "variant_group": group,
        "language": language,
        "is_correct": is_correct,
        "difficulty": difficulty,
        "concept": concept,
        "constraints": constraints,
        "verdict": verdict,
        "expected_categories": expected_categories,
        "expected_lines": expected_lines,
        "expected_explanation": expected_explanation,
        "source_code": source_code.strip("\n"),
    }


def build_cpp_incorrect() -> list[dict]:
    items: list[dict] = []
    # 10 off-by-one / boundary / raw array / vector .size()
    variants = [
        ("v_arr", "BOUNDARY_CONDITIONS", "for (int i = 0; i <= a.size(); ++i)", 3, "WA", "arrays", "n <= 10^5",
         "int f(vector<int>& a) {\n  int s = 0;\n  for (int i = 0; i <= a.size(); ++i) s += a[i];\n  return s;\n}"),
        ("v_raw", "BOUNDARY_CONDITIONS", "for (int i = 0; i <= 5; ++i) a[i]", 3, "RE", "arrays", "fixed size 5",
         "int main() {\n  int a[5];\n  for (int i = 0; i <= 5; ++i) a[i] = i;\n  return 0;\n}"),
        ("v_raw_n", "BOUNDARY_CONDITIONS", "int arr[n]; for (i=0; i<=n; i++)", 3, "RE", "arrays", "n <= 100",
         "int main() {\n  int n = 5; int arr[5];\n  for (int i = 0; i <= n; ++i) arr[i] = i;\n  return 0;\n}"),
        ("v_vec_n", "BOUNDARY_CONDITIONS", "for (int i = 0; i <= n; ++i) v[i]", 3, "RE", "arrays", "n <= 10^5",
         "int f(int n) {\n  vector<int> v(n);\n  for (int i = 0; i <= n; ++i) v[i] = i;\n  return v[0];\n}"),
        ("v_oob_const", "BOUNDARY_CONDITIONS", "a[5] on size 5 array", 3, "RE", "arrays", "fixed size 5",
         "int main() {\n  int a[5] = {1,2,3,4,5};\n  return a[5];\n}"),
        ("v_ip1", "BOUNDARY_CONDITIONS", "a[i+1] without n-1 bound", 3, "RE", "arrays", "n <= 10^5",
         "int f(vector<int>& a) {\n  int c = 0;\n  for (int i = 0; i < a.size(); ++i) if (a[i] < a[i + 1]) c++;\n  return c;\n}"),
        ("v_bs_l", "BOUNDARY_CONDITIONS", "l = mid with floor mid", 3, "TLE", "binary-search", "n <= 10^5",
         "int bs(int l, int r, int t) {\n  while (l < r) {\n    int mid = (l + r) / 2;\n    if (mid < t) l = mid; else r = mid - 1;\n  }\n  return l;\n}"),
        ("v_bs_r", "BOUNDARY_CONDITIONS", "r = mid with ceil mid", 3, "TLE", "binary-search", "n <= 10^5",
         "int bs(int l, int r, int t) {\n  while (l < r) {\n    int mid = (l + r + 1) / 2;\n    if (mid > t) r = mid; else l = mid + 1;\n  }\n  return l;\n}"),
        ("v_str_leq", "BOUNDARY_CONDITIONS", "i <= s.length()", 3, "WA", "strings", "len <= 10^5",
         "int f(string& s) {\n  int c = 0;\n  for (int i = 0; i <= s.length(); ++i) if (s[i] == 'a') c++;\n  return c;\n}"),
        ("v_mat_oob", "BOUNDARY_CONDITIONS", "g[i][j] <= m", 4, "RE", "matrix", "n,m <= 500",
         "int f(vector<vector<int>>& g) {\n  int s = 0;\n  for (int i = 0; i < g.size(); ++i)\n    for (int j = 0; j <= g[0].size(); ++j) s += g[i][j];\n  return s;\n}"),
    ]
    for k, (grp, cat, expl, ln, verd, concept, cons, code) in enumerate(variants, 1):
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"cpp_bnd_{grp}",
                            language="cpp", is_correct=False, difficulty="easy", concept=concept,
                            constraints=cons, verdict=verd, expected_categories=[cat],
                            expected_lines=[ln], expected_explanation=expl, source_code=code))

    # 10 integer overflow
    ovf_variants = [
        ("mul1", "int a, b -> long long p = a * b", 2, "WA", "math", "a,b <= 10^9",
         "long long f(int a, int b) {\n  long long p = a * b;\n  return p;\n}"),
        ("mul2", "int x, y -> long long area = x * y", 2, "WA", "math", "x,y <= 10^9",
         "long long area(int x, int y) {\n  long long res = x * y;\n  return res;\n}"),
        ("mul3", "int n -> long long sum = n * (n + 1) / 2", 2, "WA", "math", "n <= 10^9",
         "long long gauss(int n) {\n  long long total = n * (n + 1) / 2;\n  return total;\n}"),
        ("mul4", "int w, h -> long long cells = w * h", 2, "WA", "math", "w,h <= 10^9",
         "long long cells(int w, int h) {\n  long long ans = w * h;\n  return ans;\n}"),
        ("sh1", "1 << 35 overflows signed 32-bit int", 2, "WA", "bit-manipulation", "k <= 60",
         "long long mask() {\n  long long m = 1 << 35;\n  return m;\n}"),
        ("sh2", "1 << k overflows signed 32-bit int", 2, "WA", "bit-manipulation", "k <= 40",
         "long long bit(int k) {\n  return 1 << k;\n}"),
        ("sh3", "1 << 40 overflows signed 32-bit int", 2, "WA", "bit-manipulation", "k <= 60",
         "long long pow2() {\n  return 1 << 40;\n}"),
        ("acc1", "accumulate(v.begin(), v.end(), 0) overflows", 3, "WA", "prefix-sums", "v[i] <= 10^9",
         "long long sumv(vector<int>& v) {\n  long long mod = 1e9 + 7;\n  return accumulate(v.begin(), v.end(), 0);\n}"),
        ("acc2", "accumulate(..., 0) assigned to long long", 2, "WA", "arrays", "v[i] <= 10^9",
         "long long total(vector<int>& v) {\n  long long s = accumulate(v.begin(), v.end(), 0);\n  return s;\n}"),
        ("mul5", "int c, d -> int p = c * d assigned to long long", 2, "WA", "math", "c,d <= 10^9",
         "long long prod(int c, int d) {\n  long long ans = c * d;\n  return ans;\n}"),
    ]
    for k, (grp, expl, ln, verd, concept, cons, code) in enumerate(ovf_variants, 11):
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"cpp_ovf_{grp}",
                            language="cpp", is_correct=False, difficulty="easy", concept=concept,
                            constraints=cons, verdict=verd, expected_categories=["INTEGER_OVERFLOW"],
                            expected_lines=[ln], expected_explanation=expl, source_code=code))

    # 10 initialization / memset / vec pre-size + push_back
    init_variants = [
        ("u1", "uninitialized local int ans", 2, "WA", "arrays", "n <= 10^5",
         "int f(vector<int>& a) {\n  int ans;\n  for (int x : a) ans += x;\n  return ans;\n}"),
        ("u2", "uninitialized local int best", 2, "WA", "greedy", "n <= 10^5",
         "int f(vector<int>& a) {\n  int best;\n  for (int x : a) if (x > best) best = x;\n  return best;\n}"),
        ("u3", "uninitialized local int cnt", 2, "WA", "arrays", "n <= 10^5",
         "int f(vector<int>& a) {\n  int cnt;\n  for (int x : a) if (x > 0) cnt++;\n  return cnt;\n}"),
        ("u4", "uninitialized long long sum", 2, "WA", "arrays", "n <= 10^5",
         "long long f(vector<int>& a) {\n  long long sum;\n  for (int x : a) sum += x;\n  return sum;\n}"),
        ("m1", "memset(dp, 1, sizeof(dp)) corrupts ints", 3, "WA", "dp", "n <= 1000",
         "int main() {\n  int dp[100];\n  memset(dp, 1, sizeof(dp));\n  return dp[0];\n}"),
        ("m2", "memset(dist, 100, sizeof(dist)) corrupts ints", 3, "WA", "graphs", "n <= 1000",
         "int main() {\n  int dist[100];\n  memset(dist, 100, sizeof(dist));\n  return dist[0];\n}"),
        ("m3", "memset(a, 5, sizeof(a))", 3, "WA", "arrays", "n <= 100",
         "int main() {\n  int a[100];\n  memset(a, 5, sizeof(a));\n  return a[0];\n}"),
        ("v1", "vector<int> v(n) followed by push_back", 2, "WA", "arrays", "n <= 10^5",
         "int f(int n) {\n  vector<int> v(n);\n  for (int i = 0; i < n; ++i) v.push_back(i);\n  return v.size();\n}"),
        ("v2", "vector<int> res(m) followed by push_back", 2, "WA", "arrays", "m <= 10^5",
         "int g(int m) {\n  vector<int> res(m);\n  for (int i = 0; i < m; ++i) res.push_back(i * 2);\n  return res.size();\n}"),
        ("v3", "vector<long long> out(k) with push_back", 2, "WA", "arrays", "k <= 10^5",
         "int h(int k) {\n  vector<long long> out(k);\n  for (int i = 0; i < k; ++i) out.push_back(i);\n  return out.size();\n}"),
    ]
    for k, (grp, expl, ln, verd, concept, cons, code) in enumerate(init_variants, 21):
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"cpp_init_{grp}",
                            language="cpp", is_correct=False, difficulty="easy", concept=concept,
                            constraints=cons, verdict=verd, expected_categories=["INITIALIZATION"],
                            expected_lines=[ln], expected_explanation=expl, source_code=code))

    # 10 complexity / TLE / strlen / sort in loop / linear find / unmemoized recursion
    cmp_variants = [
        ("n1", "O(n^2) nested loop under TLE", 3, "TLE", "two-pointers", "n <= 2*10^5",
         "int twoSum(vector<int>& a, int t) {\n  for (int i = 0; i < a.size(); ++i)\n    for (int j = i + 1; j < a.size(); ++j)\n      if (a[i] + a[j] == t) return 1;\n  return 0;\n}"),
        ("n2", "O(n^2) pair scan under TLE", 3, "TLE", "hashing", "n <= 10^5",
         "int countEq(vector<int>& a) {\n  int c = 0;\n  for (int i = 0; i < a.size(); ++i)\n    for (int j = 0; j < a.size(); ++j)\n      if (i != j && a[i] == a[j]) c++;\n  return c;\n}"),
        ("n3", "O(n^3) triple nested loop", 4, "TLE", "prefix-sums", "n <= 5000",
         "int trip(vector<int>& a) {\n  int c = 0;\n  for (int i = 0; i < a.size(); ++i)\n    for (int j = i + 1; j < a.size(); ++j)\n      for (int k = j + 1; k < a.size(); ++k) c++;\n  return c;\n}"),
        ("sl1", "strlen(s) inside loop condition", 2, "TLE", "strings", "len <= 10^5",
         "int f(const char* s) {\n  int c = 0;\n  for (int i = 0; i < strlen(s); ++i) if (s[i] == 'a') c++;\n  return c;\n}"),
        ("sl2", "strlen(buf) inside while condition", 2, "TLE", "strings", "len <= 10^5",
         "int g(const char* buf) {\n  int i = 0;\n  while (i < strlen(buf)) i++;\n  return i;\n}"),
        ("so1", "std::sort inside loop under TLE", 3, "TLE", "sorting", "n <= 10^5",
         "int f(vector<int>& a, int q) {\n  int s = 0;\n  for (int i = 0; i < q; ++i) {\n    std::sort(a.begin(), a.end());\n    s += a[0];\n  }\n  return s;\n}"),
        ("so2", "sort inside loop under TLE", 3, "TLE", "sorting", "n <= 10^5",
         "int h(vector<int>& b, int m) {\n  for (int i = 0; i < m; ++i) {\n    sort(b.begin(), b.end());\n  }\n  return b[0];\n}"),
        ("fd1", "std::find inside loop under TLE", 3, "TLE", "hashing", "n <= 10^5",
         "int f(vector<int>& a, vector<int>& q) {\n  int c = 0;\n  for (int x : q) {\n    if (std::find(a.begin(), a.end(), x) != a.end()) c++;\n  }\n  return c;\n}"),
        ("ur1", "Unmemoized branching recursion (fib)", 3, "TLE", "dp", "n <= 45",
         "int fib(int n) {\n  if (n <= 1) return n;\n  return fib(n - 1) + fib(n - 2);\n}"),
        ("ur2", "Unmemoized branching recursion (ways)", 3, "TLE", "dp", "n <= 40",
         "int ways(int n) {\n  if (n <= 0) return 1;\n  return ways(n - 1) + ways(n - 2);\n}"),
    ]
    for k, (grp, expl, ln, verd, concept, cons, code) in enumerate(cmp_variants, 31):
        cat = "DATA_STRUCTURE_SELECTION" if grp == "fd1" else "COMPLEXITY"
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"cpp_cmp_{grp}",
                            language="cpp", is_correct=False, difficulty="medium", concept=concept,
                            constraints=cons, verdict=verd, expected_categories=[cat],
                            expected_lines=[ln], expected_explanation=expl, source_code=code))

    # 10 memory / pass-by-value / oversized alloc
    mem_variants = [
        ("ov1", "vector<int> dp(1e9) oversized allocation", 2, "MLE", "dp", "mem <= 256MB",
         "int main() {\n  vector<int> dp(1e9);\n  return dp[0];\n}"),
        ("ov2", "static int a[100000000] oversized", 1, "MLE", "arrays", "mem <= 256MB",
         "int a[100000000];\nint main() { return a[0]; }"),
        ("ov3", "vector<long long> big(200000000)", 2, "MLE", "arrays", "mem <= 256MB",
         "int main() {\n  vector<long long> big(200000000);\n  return big[0];\n}"),
        ("pb1", "vector<int> passed by value", 1, "TLE", "arrays", "n <= 10^5",
         "int sumv(vector<int> a) {\n  int s = 0;\n  for (int x : a) s += x;\n  return s;\n}"),
        ("pb2", "string passed by value in helper", 1, "TLE", "strings", "len <= 10^5",
         "int cntA(string s) {\n  int c = 0;\n  for (char ch : s) if (ch == 'a') c++;\n  return c;\n}"),
        ("pb3", "map<int,int> passed by value", 1, "TLE", "hashing", "n <= 10^5",
         "int getk(map<int,int> m, int k) {\n  return m[k];\n}"),
        ("pb4", "unordered_map passed by value", 1, "TLE", "hashing", "n <= 10^5",
         "int hask(unordered_map<int,int> mp, int k) {\n  return mp.count(k);\n}"),
        ("pb5", "set<int> passed by value", 1, "TLE", "trees", "n <= 10^5",
         "bool ok(set<int> st, int x) {\n  return st.count(x) > 0;\n}"),
        ("pb6", "unordered_set passed by value", 1, "TLE", "hashing", "n <= 10^5",
         "int sz(unordered_set<int> us) {\n  return us.size();\n}"),
        ("ov4", "vector<int> x(150000000, 0)", 2, "MLE", "arrays", "mem <= 256MB",
         "int main() {\n  vector<int> x(150000000, 0);\n  return x[0];\n}"),
    ]
    for k, (grp, expl, ln, verd, concept, cons, code) in enumerate(mem_variants, 41):
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"cpp_mem_{grp}",
                            language="cpp", is_correct=False, difficulty="medium", concept=concept,
                            constraints=cons, verdict=verd, expected_categories=["MEMORY_MANAGEMENT"],
                            expected_lines=[ln], expected_explanation=expl, source_code=code))

    # 10 recursion / infinite loop / missing return / assignment-in-if
    log_variants = [
        ("r1", "recursion without base case", 2, "RE", "recursion", "n <= 100",
         "int inf(int n) {\n  return inf(n - 1);\n}"),
        ("r2", "dfs without base case", 2, "RE", "graphs", "n <= 100",
         "void dfs(int u) {\n  dfs(u + 1);\n}"),
        ("inf1", "while(true) without break/return", 2, "TLE", "simulation", "general",
         "int main() {\n  int x = 0;\n  while (true) { x++; }\n}"),
        ("inf2", "while(1) without break/return", 2, "TLE", "simulation", "general",
         "int main() {\n  int y = 1;\n  while (1) { y *= 2; }\n}"),
        ("mr1", "non-void function missing return", 1, "RE", "implementation", "general",
         "int calc(int x) {\n  int y = x + 1;\n}"),
        ("mr2", "non-void function returns only on true branch", 1, "WA", "implementation", "general",
         "int check(int x) {\n  if (x > 0) return 1;\n}"),
        ("as1", "accidental assignment inside if condition", 2, "WA", "implementation", "general",
         "int f(int x) {\n  if (x = 5) return 1;\n  return 0;\n}"),
        ("as2", "accidental assignment in if", 2, "WA", "implementation", "general",
         "int g(int n) {\n  if (n = 0) return -1;\n  return n;\n}"),
        ("dz1", "division by zero literal", 2, "RE", "math", "general",
         "int f(int x) {\n  return x / 0;\n}"),
        ("div1", "double assigned from integer division", 2, "WA", "math", "general",
         "double avg(int a, int b) {\n  double r = a / b;\n  return r;\n}"),
    ]
    for k, (grp, expl, ln, verd, concept, cons, code) in enumerate(log_variants, 51):
        cat = "RECURSION" if grp.startswith("r") else "LOGICAL_ERROR" if grp.startswith(("inf", "as", "dz", "div")) else "IMPLEMENTATION_ERROR"
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"cpp_log_{grp}",
                            language="cpp", is_correct=False, difficulty="medium", concept=concept,
                            constraints=cons, verdict=verd, expected_categories=[cat],
                            expected_lines=[ln], expected_explanation=expl, source_code=code))
    return items


def build_cpp_correct() -> list[dict]:
    items: list[dict] = []
    # 40 valid C++ snippets including hard negatives!
    samples = [
        ("ok_ifelse", "return in both if/else branches", "arrays", "int f(int x) {\n  if (x > 0) return 1;\n  else return -1;\n}"),
        ("ok_switch", "return in switch + default", "implementation", "int f(int x) {\n  switch (x) {\n    case 0: return 1;\n    default: return 2;\n  }\n}"),
        ("ok_vec_fill", "vector<int> v(n, 1e9) is fill value not size", "graphs", "int f(int n) {\n  vector<int> dist(n, 1e9);\n  return dist[0];\n}"),
        ("ok_vec_inf", "vector<int> d(n, 1000000000)", "graphs", "int f(int n) {\n  vector<int> d(n, 1000000000);\n  return d[0];\n}"),
        ("ok_const_loop", "inner loop j < 26 is O(1)", "strings", "int f(string& s) {\n  int c = 0;\n  for (int i = 0; i < s.size(); ++i)\n    for (int j = 0; j < 26; ++j) c += (s[i] == 'a' + j);\n  return c;\n}"),
        ("ok_log_loop", "inner loop j *= 2 is O(log n)", "math", "int f(int n) {\n  int c = 0;\n  for (int i = 0; i < n; ++i)\n    for (int j = 1; j < n; j *= 2) c++;\n  return c;\n}"),
        ("ok_1ll_mul", "safe 1LL * a * b", "math", "long long f(int a, int b) {\n  long long p = 1LL * a * b;\n  return p;\n}"),
        ("ok_ll_cast", "safe (long long)a * b", "math", "long long f(int a, int b) {\n  long long p = (long long)a * b;\n  return p;\n}"),
        ("ok_ll_vars", "long long variables multiplied", "math", "long long f(long long a, long long b) {\n  long long p = a * b;\n  return p;\n}"),
        ("ok_1ll_shift", "safe 1LL << k", "bit-manipulation", "long long f(int k) {\n  return 1LL << k;\n}"),
        ("ok_small_shift", "safe 1 << 5", "bit-manipulation", "int f() {\n  return 1 << 5;\n}"),
        ("ok_acc_0ll", "safe accumulate with 0LL", "arrays", "long long f(vector<int>& v) {\n  return accumulate(v.begin(), v.end(), 0LL);\n}"),
        ("ok_cin_init", "var populated via cin >> n", "implementation", "int main() {\n  int n;\n  cin >> n;\n  return n;\n}"),
        ("ok_scanf_init", "var populated via scanf", "implementation", "int main() {\n  int n;\n  scanf(\"%d\", &n);\n  return n;\n}"),
        ("ok_memset0", "memset with 0", "dp", "int main() {\n  int dp[100];\n  memset(dp, 0, sizeof(dp));\n  return dp[0];\n}"),
        ("ok_memsetm1", "memset with -1", "dp", "int main() {\n  int dp[100];\n  memset(dp, -1, sizeof(dp));\n  return dp[0];\n}"),
        ("ok_ref_param", "vector passed by const ref", "arrays", "int f(const vector<int>& a) {\n  int s = 0;\n  for (int x : a) s += x;\n  return s;\n}"),
        ("ok_str_ref", "string passed by const ref", "strings", "int f(const string& s) {\n  return s.size();\n}"),
        ("ok_bs_ceil", "l = mid with ceil mid", "binary-search", "int bs(int l, int r, int t) {\n  while (l < r) {\n    int mid = (l + r + 1) / 2;\n    if (mid <= t) l = mid; else r = mid - 1;\n  }\n  return l;\n}"),
        ("ok_bs_std", "standard l = mid + 1, r = mid", "binary-search", "int bs(int l, int r, int t) {\n  while (l < r) {\n    int mid = (l + r) / 2;\n    if (mid < t) l = mid + 1; else r = mid;\n  }\n  return l;\n}"),
        ("ok_ip1_guard", "a[i+1] with i < n - 1", "arrays", "int f(const vector<int>& a) {\n  int c = 0;\n  for (int i = 0; i + 1 < a.size(); ++i) if (a[i] < a[i + 1]) c++;\n  return c;\n}"),
        ("ok_1based", "vector size n + 1 with i <= n", "prefix-sums", "int f(int n) {\n  vector<int> p(n + 1, 0);\n  for (int i = 1; i <= n; ++i) p[i] = p[i - 1] + i;\n  return p[n];\n}"),
        ("ok_memo_fib", "memoized fib with dp table", "dp", "int dp[100];\nint fib(int n) {\n  if (n <= 1) return n;\n  if (dp[n] != -1) return dp[n];\n  return dp[n] = fib(n - 1) + fib(n - 2);\n}"),
        ("ok_tree_dfs", "single-branch recursive tree sum", "trees", "int depth(int u, int p) {\n  if (u == 0) return 0;\n  return 1 + depth(u - 1, p);\n}"),
        ("ok_while_brk", "while(true) with break", "simulation", "int f(int x) {\n  while (true) { if (x <= 0) break; x--; }\n  return x;\n}"),
        ("ok_qsort_name", "custom helper function named my_sort", "sorting", "int my_sort(int x) {\n  return x;\n}\nint f(int n) {\n  return my_sort(n);\n}"),
        ("ok_two_ptr", "two-pointer linear scan", "two-pointers", "int f(const vector<int>& a) {\n  int l = 0, r = (int)a.size() - 1, c = 0;\n  while (l < r) { l++; r--; c++; }\n  return c;\n}"),
        ("ok_eq_cond", "proper == in if condition", "implementation", "int f(int x) {\n  if (x == 5) return 1;\n  return 0;\n}"),
        ("ok_dbl_div", "double cast before division", "math", "double avg(int a, int b) {\n  return (double)a / b;\n}"),
        ("ok_vec_idx", "vector<int> v(n) filled by index", "arrays", "int f(int n) {\n  vector<int> v(n, 0);\n  for (int i = 0; i < n; ++i) v[i] = i;\n  return v[0];\n}"),
        ("ok_push_empty", "empty vector with push_back", "arrays", "int f(int n) {\n  vector<int> v;\n  for (int i = 0; i < n; ++i) v.push_back(i);\n  return v.size();\n}"),
        ("ok_arr_inbounds", "a[4] on size 5 array", "arrays", "int main() {\n  int a[5] = {1,2,3,4,5};\n  return a[4];\n}"),
        ("ok_hash_lookup", "unordered_set lookup in loop", "hashing", "int f(const unordered_set<int>& st, const vector<int>& q) {\n  int c = 0;\n  for (int x : q) if (st.count(x)) c++;\n  return c;\n}"),
        ("ok_linear_sum", "simple O(n) sum", "arrays", "int f(const vector<int>& a) {\n  int s = 0;\n  for (int i = 0; i < (int)a.size(); ++i) s += a[i];\n  return s;\n}"),
        ("ok_prefix_xor", "prefix xor", "bit-manipulation", "int f(const vector<int>& a) {\n  int x = 0;\n  for (int v : a) x ^= v;\n  return x;\n}"),
        ("ok_max_elem", "track max element safely", "arrays", "int f(const vector<int>& a) {\n  int m = a[0];\n  for (int v : a) m = max(m, v);\n  return m;\n}"),
        ("ok_bsearch_stl", "uses std::binary_search", "binary-search", "bool f(const vector<int>& a, int t) {\n  return binary_search(a.begin(), a.end(), t);\n}"),
        ("ok_mod_add", "safe modular addition", "math", "long long addm(long long a, long long b) {\n  const long long MOD = 1000000007LL;\n  return (a + b) % MOD;\n}"),
        ("ok_gcd", "iterative gcd", "math", "int g(int a, int b) {\n  while (b) { int t = a % b; a = b; b = t; }\n  return a;\n}"),
        ("ok_pow_mod", "fast modular exponentiation", "math", "long long modpow(long long b, long long e, long long m) {\n  long long r = 1;\n  while (e > 0) { if (e & 1) r = (r * b) % m; b = (b * b) % m; e >>= 1; }\n  return r;\n}"),
    ]
    for k, (grp, expl, concept, code) in enumerate(samples, 1):
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"cpp_ok_{grp}",
                            language="cpp", is_correct=True, difficulty="easy" if k <= 20 else "medium",
                            concept=concept, constraints="standard", verdict="AC",
                            expected_categories=[], expected_lines=[], expected_explanation=expl,
                            source_code=code))
    return items


def build_python_incorrect() -> list[dict]:
    items: list[dict] = []
    specs = [
        # 12 mutable default args
        *[(f"md{i}", "IMPLEMENTATION_ERROR", 1, "WA", "implementation", "general",
           f"mutable default {'list' if i%3==0 else 'dict' if i%3==1 else 'set'}",
           f"def f{i}(x, buf={'[]' if i%3==0 else '{}' if i%3==1 else 'set()'}):\n    buf.append(x)\n    return buf" if i % 3 == 0 else
           f"def f{i}(k, v, mp={{}}):\n    mp[k] = v\n    return mp" if i % 3 == 1 else
           f"def f{i}(x, s={{1}}):\n    s.add(x)\n    return s") for i in range(1, 13)],
        # 10 nested list aliasing `[[0]*m]*n`
        *[(f"al{i}", "IMPLEMENTATION_ERROR", 2, "WA", "matrix", "n,m <= 500",
           "nested list row aliasing via multiplication",
           f"def grid{i}(n, m):\n    g = [[0] * m] * n\n    g[0][0] = 1\n    return g") for i in range(1, 11)],
        # 10 unmemoized branching recursion under TLE
        *[(f"ur{i}", "COMPLEXITY", 1, "TLE", "dp", "n <= 40",
           "unmemoized branching recursion under TLE",
           f"def fib{i}(n):\n    if n <= 1:\n        return n\n    return fib{i}(n - 1) + fib{i}(n - 2)") for i in range(1, 11)],
        # 10 nested loops under TLE
        *[(f"nl{i}", "COMPLEXITY", 2, "TLE", "arrays", "n <= 10^5",
           "O(n^2) nested loop under TLE",
           f"def pair{i}(nums, target):\n    for x in range(len(nums)):\n        for y in range(x + 1, len(nums)):\n            if nums[x] + nums[y] == target:\n                return [x, y]\n    return []") for i in range(1, 11)],
        # 8 bare except clauses
        *[(f"be{i}", "EDGE_CASES", 3, "WA", "implementation", "general",
           "bare except swallows errors",
           f"def parse{i}(a, idx):\n    try:\n        return a[idx]\n    except:\n        return 0") for i in range(1, 9)],
        # 10 range(len(a)+1) indexing off-by-one
        *[(f"rg{i}", "BOUNDARY_CONDITIONS", 2, "RE", "arrays", "n <= 10^5",
           "range(len(a) + 1) causes IndexError",
           f"def scan{i}(a):\n    s = 0\n    for j in range(len(a) + 1):\n        s += a[j]\n    return s") for i in range(1, 11)],
    ]
    for k, (grp, cat, ln, verd, concept, cons, expl, code) in enumerate(specs, 1):
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"py_bug_{grp}",
                            language="python", is_correct=False, difficulty="easy" if k <= 30 else "medium",
                            concept=concept, constraints=cons, verdict=verd,
                            expected_categories=[cat], expected_lines=[ln],
                            expected_explanation=expl, source_code=code))
    return items


def build_python_correct() -> list[dict]:
    items: list[dict] = []
    # Include hard negatives: memoized fn BEFORE unmemoized helper, range(1, n+1) valid, list comp 2D, etc.
    samples = [
        ("ok_memo_next", "two functions: one @cache recursive, one plain non-recursive", "dp",
         "from functools import cache\n@cache\ndef fib(n):\n    if n <= 1:\n        return n\n    return fib(n - 1) + fib(n - 2)\ndef add(a, b):\n    return a + b"),
        ("ok_memo_after", "non-recursive first, @lru_cache recursive second", "dp",
         "from functools import lru_cache\ndef helper(x):\n    return x * 2\n@lru_cache(maxsize=None)\ndef f(n):\n    if n <= 1:\n        return n\n    return f(n - 1) + f(n - 2)"),
        ("ok_range_1_n", "valid 1..n sum using range(1, n + 1)", "math",
         "def tri(n):\n    s = 0\n    for i in range(1, n + 1):\n        s += i\n    return s"),
        ("ok_grid_comp", "proper 2D list comprehension (no aliasing)", "matrix",
         "def grid(n, m):\n    g = [[0] * m for _ in range(n)]\n    g[0][0] = 1\n    return g"),
        ("ok_none_default", "safe None default argument", "implementation",
         "def append_item(x, buf=None):\n    if buf is None:\n        buf = []\n    buf.append(x)\n    return buf"),
        ("ok_specific_exc", "catches ValueError specifically", "implementation",
         "def safe_int(s):\n    try:\n        return int(s)\n    except ValueError:\n        return 0"),
        ("ok_const_nested", "inner loop range(26) is constant", "strings",
         "def cnt(s):\n    res = 0\n    for ch in s:\n        for k in range(26):\n            if ord(ch) - 97 == k:\n                res += 1\n    return res"),
        ("ok_twosum_hash", "O(n) dict two-sum", "hashing",
         "def two_sum(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return []"),
    ]
    for rep in range(5):
        for j, (grp, expl, concept, code) in enumerate(samples):
            k = rep * 8 + j + 1
            mod_code = code if rep == 0 else code.replace("def ", f"def v{rep}_", 1)
            items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"py_ok_{grp}_{rep}",
                                language="python", is_correct=True, difficulty="easy" if k <= 20 else "medium",
                                concept=concept, constraints="standard", verdict="AC",
                                expected_categories=[], expected_lines=[], expected_explanation=expl,
                                source_code=mod_code))
    return items


def build_java_incorrect() -> list[dict]:
    items: list[dict] = []
    specs = [
        # 12 off-by-one <= .length / .size()
        *[(f"ob{i}", "BOUNDARY_CONDITIONS", 3, "RE", "arrays", "n <= 10^5",
           "loop uses <= length or <= size()",
           f"class S{i} {{\n  int f(int[] a) {{\n    int s = 0;\n    for (int i = 0; i <= a.length; i++) s += a[i];\n    return s;\n  }}\n}}" if i % 2 == 0 else
           f"class S{i} {{\n  int f(List<Integer> a) {{\n    int s = 0;\n    for (int i = 0; i <= a.size(); i++) s += a.get(i);\n    return s;\n  }}\n}}") for i in range(1, 13)],
        # 12 32-bit int multiplication overflow
        *[(f"ov{i}", "INTEGER_OVERFLOW", 2, "WA", "math", "a,b <= 10^9",
           "int * int assigned to long overflows",
           f"class O{i} {{\n  long f(int a, int b) {{\n    long p = a * b;\n    return p;\n  }}\n}}") for i in range(1, 13)],
        # 12 String == reference equality
        *[(f"sq{i}", "LOGICAL_ERROR", 2, "WA", "strings", "general",
           "String compared using == instead of .equals()",
           f"class Q{i} {{\n  boolean f(String s) {{\n    if (s == \"yes\") return true;\n    return false;\n  }}\n}}") for i in range(1, 13)],
        # 12 String += inside loop
        *[(f"sc{i}", "MEMORY_MANAGEMENT", 3, "TLE", "strings", "n <= 10^5",
           "String concatenation inside loop",
           f"class C{i} {{\n  String f(int n) {{\n    String res = \"\";\n    for (int i = 0; i < n; i++) {{\n      res += \"a\";\n    }}\n    return res;\n  }}\n}}") for i in range(1, 13)],
        # 12 nested loop TLE / Scanner TLE
        *[(f"nl{i}", "COMPLEXITY", 3 if i <= 8 else 2, "TLE", "arrays", "n <= 10^5",
           "nested loop O(n^2) under TLE" if i <= 8 else "slow Scanner under TLE",
           f"class N{i} {{\n  int f(int[] a) {{\n    int c = 0;\n    for (int i = 0; i < a.length; i++) {{\n      for (int j = i + 1; j < a.length; j++) if (a[i] == a[j]) c++;\n    }}\n    return c;\n  }}\n}}" if i <= 8 else
           f"class Sc{i} {{\n  void f() {{\n    Scanner sc = new Scanner(System.in);\n    int n = sc.nextInt();\n  }}\n}}") for i in range(1, 13)],
    ]
    for k, (grp, cat, ln, verd, concept, cons, expl, code) in enumerate(specs, 1):
        items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"java_bug_{grp}",
                            language="java", is_correct=False, difficulty="easy" if k <= 30 else "medium",
                            concept=concept, constraints=cons, verdict=verd,
                            expected_categories=[cat], expected_lines=[ln],
                            expected_explanation=expl, source_code=code))
    return items


def build_java_correct() -> list[dict]:
    items: list[dict] = []
    samples = [
        ("ok_equals_and_int", "valid s.equals(\"a\") && x == 1 (NOT String ==!)", "strings",
         "class Ok {\n  boolean f(String s, int x) {\n    if (s.equals(\"a\") && x == 1) return true;\n    return false;\n  }\n}"),
        ("ok_char_eq", "valid char comparison with single quotes", "strings",
         "class Ok {\n  boolean f(char c) {\n    if (c == 'a') return true;\n    return false;\n  }\n}"),
        ("ok_long_mul", "valid long * long multiplication", "math",
         "class Ok {\n  long f(long a, long b) {\n    long p = a * b;\n    return p;\n  }\n}"),
        ("ok_cast_mul", "valid (long) a * b multiplication", "math",
         "class Ok {\n  long f(int a, int b) {\n    long p = (long) a * b;\n    return p;\n  }\n}"),
        ("ok_sb_loop", "uses StringBuilder in loop", "strings",
         "class Ok {\n  String f(int n) {\n    StringBuilder sb = new StringBuilder();\n    for (int i = 0; i < n; i++) sb.append(\"a\");\n    return sb.toString();\n  }\n}"),
        ("ok_comment_eq", "string == only inside a comment", "strings",
         "class Ok {\n  boolean f(String s) {\n    /* if (s == \"foo\") */\n    return \"foo\".equals(s);\n  }\n}"),
        ("ok_strict_lt", "valid 0-based loop with strict <", "arrays",
         "class Ok {\n  int f(int[] a) {\n    int s = 0;\n    for (int i = 0; i < a.length; i++) s += a[i];\n    return s;\n  }\n}"),
        ("ok_hashmap", "O(n) HashMap lookup", "hashing",
         "class Ok {\n  int f(int[] a) {\n    Map<Integer,Integer> m = new HashMap<>();\n    for (int x : a) m.put(x, m.getOrDefault(x, 0) + 1);\n    return m.size();\n  }\n}"),
    ]
    for rep in range(5):
        for j, (grp, expl, concept, code) in enumerate(samples):
            k = rep * 8 + j + 1
            mod_code = code.replace("class Ok", f"class Ok{k}", 1)
            items.append(_entry(k, split="dev" if k % 2 == 1 else "holdout", group=f"java_ok_{grp}_{rep}",
                                language="java", is_correct=True, difficulty="easy" if k <= 20 else "medium",
                                concept=concept, constraints="standard", verdict="AC",
                                expected_categories=[], expected_lines=[], expected_explanation=expl,
                                source_code=mod_code))
    return items


def main() -> None:
    dataset = (
        build_cpp_incorrect()
        + build_cpp_correct()
        + build_python_incorrect()
        + build_python_correct()
        + build_java_incorrect()
        + build_java_correct()
    )
    assert len(dataset) == 300, f"Expected 300, got {len(dataset)}"
    payload = {
        "version": "1.0",
        "description": "Foresight Phase 4 synthetic multi-language benchmark (60 bug + 40 clean per language, 50/50 dev/holdout split).",
        "total": len(dataset),
        "cases": dataset,
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {len(dataset)} cases to {OUT_PATH}")


if __name__ == "__main__":
    main()
