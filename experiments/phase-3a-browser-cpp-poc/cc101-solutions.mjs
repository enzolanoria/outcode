// Idiomatic CC101 C++17 reference solutions for all 73 CC101 problems (Lessons 1-8).
// Isolated POC asset — never imported by apps/web, apps/realtime, or apps/worker.

export const CC101_CPP_SOLUTIONS = {
  // ===== Lesson 1: Fundamentals (8) =====
  "lab-welcome-banner": `#include <iostream>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    std::cout << "=== OUTCODE LAB " << n << " ===\\n"
              << "Course: CC101\\n"
              << "Status: READY\\n";
    return 0;
}
`,
  "quoted-motto-card": `#include <iostream>
#include <string>
int main() {
    std::string handle, year;
    if (!(std::cin >> handle >> year)) return 0;
    std::cout << "Student: \\"" << handle << "\\"\\n"
              << "Folder: C:\\\\cc101\\\\" << year << "\\\\" << handle << "\\n";
    return 0;
}
`,
  "tabular-schedule-row": `#include <iostream>
#include <string>
int main() {
    std::string subject, room, day;
    if (!(std::cin >> subject >> room >> day)) return 0;
    std::cout << "SUBJECT\\tROOM\\tDAY\\n"
              << subject << "\\t" << room << "\\t" << day << "\\n";
    return 0;
}
`,
  "echo-integer-triplet": `#include <iostream>
int main() {
    long long a, b, c;
    if (!(std::cin >> a >> b >> c)) return 0;
    std::cout << "First: " << a << "\\n"
              << "Second: " << b << "\\n"
              << "Third: " << c << "\\n"
              << "Reverse: " << c << " " << b << " " << a << "\\n";
    return 0;
}
`,
  "student-id-badge": `#include <iostream>
#include <string>
int main() {
    std::string section, seat, nickname;
    if (!(std::cin >> section >> seat >> nickname)) return 0;
    std::cout << "ID: BSCS-" << section << "-" << seat << "\\n"
              << "Name: " << nickname << "\\n";
    return 0;
}
`,
  "pair-swap-preview": `#include <iostream>
int main() {
    long long x, y;
    if (!(std::cin >> x >> y)) return 0;
    std::cout << "Before: " << x << " " << y << "\\n";
    long long tmp = x;
    x = y;
    y = tmp;
    std::cout << "After: " << x << " " << y << "\\n";
    return 0;
}
`,
  "framed-tag-sign": `#include <iostream>
#include <string>
int main() {
    char b;
    std::string tag;
    if (!(std::cin >> b >> tag)) return 0;
    std::cout << b << b << b << b << b << b << b << "\\n"
              << b << " " << tag << " " << b << "\\n"
              << b << b << b << b << b << b << b << "\\n";
    return 0;
}
`,
  "canteen-menu-preview": `#include <iostream>
#include <string>
int main() {
    std::string i1, p1, i2, p2;
    if (!(std::cin >> i1 >> p1 >> i2 >> p2)) return 0;
    std::cout << "\\"MENU\\"\\tPHP\\n"
              << i1 << "\\t" << p1 << "\\n"
              << i2 << "\\t" << p2 << "\\n";
    return 0;
}
`,

  // ===== Lesson 2: Operators (9) =====
  "campus-change-counter": `#include <iostream>
int main() {
    long long rem;
    if (!(std::cin >> rem)) return 0;
    long long c20 = rem / 20; rem %= 20;
    long long c10 = rem / 10; rem %= 10;
    long long c5 = rem / 5; rem %= 5;
    long long c1 = rem;
    std::cout << c20 << " " << c10 << " " << c5 << " " << c1 << " " << (c20 + c10 + c5 + c1) << "\\n";
    return 0;
}
`,
  "receipt-discount-split": `#include <iostream>
int main() {
    long long subtotal, discountPct, members;
    if (!(std::cin >> subtotal >> discountPct >> members)) return 0;
    long long discount = (subtotal * discountPct) / 100;
    long long net = subtotal - discount;
    std::cout << net << " " << (net / members) << " " << (net % members) << "\\n";
    return 0;
}
`,
  "time-seconds-unpacker": `#include <iostream>
int main() {
    long long s;
    if (!(std::cin >> s)) return 0;
    std::cout << (s / 3600) << " " << ((s % 3600) / 60) << " " << (s % 60) << "\\n";
    return 0;
}
`,
  "border-tile-counter": `#include <iostream>
int main() {
    long long w, h;
    if (!(std::cin >> w >> h)) return 0;
    long long perimeter = 2 * (w + h);
    long long total = w * h;
    long long border = total - (w - 2) * (h - 2);
    std::cout << perimeter << " " << total << " " << border << "\\n";
    return 0;
}
`,
  "wallet-compound-ledger": `#include <iostream>
int main() {
    long long b, dep, fee, bonus, divv;
    if (!(std::cin >> b >> dep >> fee >> bonus >> divv)) return 0;
    b += dep; long long s1 = b;
    b -= fee; long long s2 = b;
    b *= bonus; long long s3 = b;
    b /= divv; long long s4 = b;
    std::cout << s1 << " " << s2 << " " << s3 << " " << s4 << "\\n";
    return 0;
}
`,
  "score-wrap-assignment": `#include <iostream>
int main() {
    long long p, addVal, scale, cap;
    if (!(std::cin >> p >> addVal >> scale >> cap)) return 0;
    p += addVal;
    p *= scale;
    long long beforeWrap = p;
    p %= cap;
    std::cout << beforeWrap << " " << p << "\\n";
    return 0;
}
`,
  "permission-bit-inspector": `#include <iostream>
int main() {
    int a, b;
    if (!(std::cin >> a >> b)) return 0;
    std::cout << (a & b) << " " << (a | b) << " " << (a ^ b) << "\\n";
    return 0;
}
`,
  "bit-shift-scaler": `#include <iostream>
int main() {
    int x, k;
    if (!(std::cin >> x >> k)) return 0;
    std::cout << (x << k) << " " << (x >> k) << "\\n";
    return 0;
}
`,
  "flag-bit-editor": `#include <iostream>
int main() {
    int mask, k;
    if (!(std::cin >> mask >> k)) return 0;
    int bit = (mask >> k) & 1;
    int withSet = mask | (1 << k);
    int withClear = mask & ~(1 << k);
    int withToggle = mask ^ (1 << k);
    std::cout << bit << " " << withSet << " " << withClear << " " << withToggle << "\\n";
    return 0;
}
`,

  // ===== Lesson 3: Strings (6) =====
  "full-name-greeting": `#include <iostream>
#include <string>
int main() {
    std::string fullName, program;
    std::getline(std::cin, fullName);
    std::getline(std::cin, program);
    if (!fullName.empty() && fullName.back() == '\\r') fullName.pop_back();
    if (!program.empty() && program.back() == '\\r') program.pop_back();
    std::cout << "Hello, " << fullName << "! Welcome to " << program << ".\\n"
              << "Characters: " << fullName.length() << "\\n";
    return 0;
}
`,
  "course-tag-combiner": `#include <iostream>
#include <string>
int main() {
    std::string year, title;
    std::cin >> year;
    std::cin.ignore(10000, '\\n');
    std::getline(std::cin, title);
    if (!title.empty() && title.back() == '\\r') title.pop_back();
    std::cout << "[" << year << "] " << title << "\\n"
              << title.length() << "\\n";
    return 0;
}
`,
  "word-endpoints-badge": `#include <iostream>
#include <string>
int main() {
    std::string s;
    if (!(std::cin >> s)) return 0;
    char first = s[0];
    char last = s[s.length() - 1];
    std::cout << s.length() << " " << first << " " << last << " " << first << last << "\\n";
    return 0;
}
`,
  "initials-monogram-builder": `#include <iostream>
#include <string>
int main() {
    std::string first, middle, last;
    if (!(std::cin >> first >> middle >> last)) return 0;
    std::cout << first[0] << "." << middle[0] << "." << last[0] << ".\\n"
              << last << ", " << first << " " << middle[0] << ".\\n";
    return 0;
}
`,
  "fixed-slot-char-swap": `#include <iostream>
#include <string>
int main() {
    std::string s;
    char ch;
    if (!(std::cin >> s >> ch)) return 0;
    char tmp = s[0];
    s[0] = s[s.length() - 1];
    s[s.length() - 1] = tmp;
    std::cout << s << "\\n";
    s[0] = ch;
    std::cout << s << "\\n";
    return 0;
}
`,
  "email-handle-composer": `#include <iostream>
#include <string>
int main() {
    std::string first, last, domain;
    if (!(std::cin >> first >> last >> domain)) return 0;
    std::string email = first + "." + last + "@" + domain;
    std::cout << email << "\\n" << email.length() << "\\n";
    return 0;
}
`,

  // ===== Lesson 4: Typecasting (5) =====
  "ascii-code-bridge": `#include <iostream>
int main() {
    char ch;
    int code;
    if (!(std::cin >> ch >> code)) return 0;
    std::cout << static_cast<int>(ch) << " "
              << static_cast<char>(code) << " "
              << static_cast<char>(code + 1) << "\\n";
    return 0;
}
`,
  "exact-quiz-average": `#include <iostream>
#include <iomanip>
int main() {
    int a, b, c, d;
    if (!(std::cin >> a >> b >> c >> d)) return 0;
    int sum = a + b + c + d;
    std::cout << (sum / 4) << " " << std::fixed << std::setprecision(2)
              << (static_cast<double>(sum) / 4.0) << "\\n";
    return 0;
}
`,
  "price-whole-and-cents": `#include <iostream>
#include <cmath>
int main() {
    double val;
    if (!(std::cin >> val)) return 0;
    int whole = static_cast<int>(val);
    int cents = static_cast<int>(std::round((val - whole) * 100.0));
    std::cout << whole << " " << cents << "\\n";
    return 0;
}
`,
  "ratio-split-preview": `#include <iostream>
#include <iomanip>
int main() {
    int scored, total;
    if (!(std::cin >> scored >> total)) return 0;
    int wholePct = (scored * 100) / total;
    double exactPct = (static_cast<double>(scored) * 100.0) / static_cast<double>(total);
    std::cout << wholePct << " " << std::fixed << std::setprecision(2) << exactPct << "\\n";
    return 0;
}
`,
  "letter-alphabet-shift": `#include <iostream>
int main() {
    char ch;
    int k;
    if (!(std::cin >> ch >> k)) return 0;
    int offset = static_cast<int>(ch) - 65;
    char shifted = static_cast<char>(65 + ((offset + k) % 26));
    std::cout << (offset + 1) << " " << shifted << "\\n";
    return 0;
}
`,

  // ===== Lesson 5: Built-in Libraries (9) =====
  "char-case-flipper": `#include <iostream>
#include <cctype>
int main() {
    char c1, c2, c3;
    if (!(std::cin >> c1 >> c2 >> c3)) return 0;
    std::cout << static_cast<char>(std::toupper(static_cast<unsigned char>(c1)))
              << static_cast<char>(std::toupper(static_cast<unsigned char>(c2)))
              << static_cast<char>(std::toupper(static_cast<unsigned char>(c3))) << "\\n"
              << static_cast<char>(std::tolower(static_cast<unsigned char>(c1)))
              << static_cast<char>(std::tolower(static_cast<unsigned char>(c2)))
              << static_cast<char>(std::tolower(static_cast<unsigned char>(c3))) << "\\n";
    return 0;
}
`,
  "char-type-flags": `#include <iostream>
#include <cctype>
int main() {
    char ch;
    if (!(std::cin >> ch)) return 0;
    unsigned char u = static_cast<unsigned char>(ch);
    std::cout << static_cast<bool>(std::isalpha(u)) << " "
              << static_cast<bool>(std::isdigit(u)) << " "
              << static_cast<bool>(std::isupper(u)) << " "
              << static_cast<bool>(std::islower(u)) << "\\n";
    return 0;
}
`,
  "word-title-pair": `#include <iostream>
#include <string>
#include <cctype>
int main() {
    std::string a, b;
    if (!(std::cin >> a >> b)) return 0;
    for (std::size_t i = 0; i < a.size(); ++i) {
        unsigned char u = static_cast<unsigned char>(a[i]);
        a[i] = static_cast<char>(i == 0 ? std::toupper(u) : std::tolower(u));
    }
    for (std::size_t i = 0; i < b.size(); ++i) {
        unsigned char u = static_cast<unsigned char>(b[i]);
        b[i] = static_cast<char>(i == 0 ? std::toupper(u) : std::tolower(u));
    }
    std::cout << a << " " << b << "\\n";
    return 0;
}
`,
  "substring-slice-extractor": `#include <iostream>
#include <string>
int main() {
    std::string s;
    std::size_t pos, len;
    if (!(std::cin >> s >> pos >> len)) return 0;
    std::cout << s.substr(pos, len) << "\\n";
    return 0;
}
`,
  "keyword-first-index": `#include <iostream>
#include <string>
int main() {
    std::string text, needle;
    if (!(std::cin >> text >> needle)) return 0;
    std::size_t idx = text.find(needle);
    if (idx == std::string::npos) std::cout << -1 << "\\n";
    else std::cout << idx << "\\n";
    return 0;
}
`,
  "string-patch-editor": `#include <iostream>
#include <string>
int main() {
    std::string s, rep;
    std::size_t pos, len;
    if (!(std::cin >> s >> pos >> len >> rep)) return 0;
    s.replace(pos, len, rep);
    std::cout << s << "\\n" << s.length() << "\\n";
    return 0;
}
`,
  "crate-pack-bounds": `#include <iostream>
#include <cmath>
int main() {
    double items, cap;
    if (!(std::cin >> items >> cap)) return 0;
    std::cout << static_cast<long long>(std::floor(items / cap)) << " "
              << static_cast<long long>(std::ceil(items / cap)) << "\\n";
    return 0;
}
`,
  "grid-diagonal-distance": `#include <iostream>
#include <cmath>
#include <iomanip>
int main() {
    long long x1, y1, x2, y2;
    if (!(std::cin >> x1 >> y1 >> x2 >> y2)) return 0;
    long long dx = std::abs(x2 - x1);
    long long dy = std::abs(y2 - y1);
    double euc = std::sqrt(static_cast<double>(dx * dx + dy * dy));
    std::cout << (dx + dy) << " " << std::fixed << std::setprecision(2) << euc << "\\n";
    return 0;
}
`,
  "power-and-root-meter": `#include <iostream>
#include <cmath>
int main() {
    long long base, expv, area;
    if (!(std::cin >> base >> expv >> area)) return 0;
    long long absBase = std::abs(base);
    long long pwr = static_cast<long long>(std::llround(std::pow(static_cast<double>(base), static_cast<double>(expv))));
    long long root = static_cast<long long>(std::floor(std::sqrt(static_cast<double>(area))));
    std::cout << absBase << " " << pwr << " " << root << "\\n";
    return 0;
}
`,

  // ===== Lesson 6: Selection (12) =====
  "passing-cutoff-checker": `#include <iostream>
int main() {
    int score, cutoff;
    if (!(std::cin >> score >> cutoff)) return 0;
    if (score >= cutoff) std::cout << "PASS " << (score - cutoff) << "\\n";
    else std::cout << "FAIL " << (cutoff - score) << "\\n";
    return 0;
}
`,
  "parity-and-sign-tag": `#include <iostream>
int main() {
    long long n;
    if (!(std::cin >> n)) return 0;
    if (n == 0) {
        std::cout << "ZERO\\n";
    } else {
        std::cout << (n > 0 ? "POSITIVE " : "NEGATIVE ")
                  << (n % 2 == 0 ? "EVEN\\n" : "ODD\\n");
    }
    return 0;
}
`,
  "temperature-band-converter": `#include <iostream>
int main() {
    int c;
    if (!(std::cin >> c)) return 0;
    int f10 = c * 18 + 320;
    std::cout << f10 << " ";
    if (c < 18) std::cout << "COLD\\n";
    else if (c <= 26) std::cout << "MILD\\n";
    else if (c <= 33) std::cout << "WARM\\n";
    else std::cout << "HOT\\n";
    return 0;
}
`,
  "grade-equivalent-mapper": `#include <iostream>
int main() {
    int s;
    if (!(std::cin >> s)) return 0;
    if (s < 0 || s > 100) std::cout << "INVALID\\n";
    else if (s >= 98) std::cout << "1.00 PASS\\n";
    else if (s >= 94) std::cout << "1.25 PASS\\n";
    else if (s >= 90) std::cout << "1.50 PASS\\n";
    else if (s >= 86) std::cout << "1.75 PASS\\n";
    else if (s >= 82) std::cout << "2.00 PASS\\n";
    else if (s >= 78) std::cout << "2.25 PASS\\n";
    else if (s >= 75) std::cout << "2.50 PASS\\n";
    else if (s >= 70) std::cout << "3.00 PASS\\n";
    else std::cout << "5.00 FAIL\\n";
    return 0;
}
`,
  "leap-year-validator": `#include <iostream>
int main() {
    int y;
    if (!(std::cin >> y)) return 0;
    if ((y % 4 == 0 && y % 100 != 0) || (y % 400 == 0)) std::cout << "LEAP\\n";
    else std::cout << "COMMON\\n";
    return 0;
}
`,
  "lab-access-gate": `#include <iostream>
int main() {
    int hasId, cleared, isStaff, hour;
    if (!(std::cin >> hasId >> cleared >> isStaff >> hour)) return 0;
    if (hasId == 0) std::cout << "DENIED NO_ID\\n";
    else if (isStaff == 1) std::cout << "GRANTED STAFF\\n";
    else if (cleared == 0) std::cout << "DENIED UNCLEARED\\n";
    else if (hour < 7 || hour > 20) std::cout << "DENIED CLOSED\\n";
    else std::cout << "GRANTED STUDENT\\n";
    return 0;
}
`,
  "triangle-frame-check": `#include <iostream>
int main() {
    long long a, b, c;
    if (!(std::cin >> a >> b >> c)) return 0;
    if (a <= 0 || b <= 0 || c <= 0 || a + b <= c || a + c <= b || b + c <= a) {
        std::cout << "INVALID\\n";
    } else if (a == b && b == c) {
        std::cout << "EQUILATERAL\\n";
    } else if (a == b || b == c || a == c) {
        std::cout << "ISOSCELES\\n";
    } else {
        std::cout << "SCALENE\\n";
    }
    return 0;
}
`,
  "campus-building-switch": `#include <iostream>
#include <cctype>
int main() {
    char ch;
    if (!(std::cin >> ch)) return 0;
    ch = static_cast<char>(std::toupper(static_cast<unsigned char>(ch)));
    switch (ch) {
        case 'A': std::cout << "ADMIN\\n"; break;
        case 'C': std::cout << "COMPUTING\\n"; break;
        case 'E': std::cout << "ENGINEERING\\n"; break;
        case 'L': std::cout << "LIBRARY\\n"; break;
        case 'S': std::cout << "SCIENCE\\n"; break;
        default: std::cout << "UNKNOWN\\n"; break;
    }
    return 0;
}
`,
  "mini-op-calculator": `#include <iostream>
int main() {
    long long a, b;
    char op;
    if (!(std::cin >> a >> op >> b)) return 0;
    switch (op) {
        case '+': std::cout << (a + b) << "\\n"; break;
        case '-': std::cout << (a - b) << "\\n"; break;
        case '*': std::cout << (a * b) << "\\n"; break;
        case '/':
            if (b == 0) std::cout << "DIV_ZERO\\n";
            else std::cout << (a / b) << "\\n";
            break;
        case '%':
            if (b == 0) std::cout << "DIV_ZERO\\n";
            else std::cout << (a % b) << "\\n";
            break;
        default: std::cout << "INVALID_OP\\n"; break;
    }
    return 0;
}
`,
  "coordinate-quadrant-finder": `#include <iostream>
int main() {
    long long x, y;
    if (!(std::cin >> x >> y)) return 0;
    if (x == 0 && y == 0) std::cout << "ORIGIN\\n";
    else if (y == 0) std::cout << "X_AXIS\\n";
    else if (x == 0) std::cout << "Y_AXIS\\n";
    else if (x > 0 && y > 0) std::cout << "Q1\\n";
    else if (x < 0 && y > 0) std::cout << "Q2\\n";
    else if (x < 0 && y < 0) std::cout << "Q3\\n";
    else std::cout << "Q4\\n";
    return 0;
}
`,
  "shipping-tier-calculator": `#include <iostream>
int main() {
    int zone, kg, express;
    if (!(std::cin >> zone >> kg >> express)) return 0;
    if (zone < 1 || zone > 3 || kg <= 0 || kg > 30) {
        std::cout << "INVALID\\n";
        return 0;
    }
    int base = 0;
    if (zone == 1) base = (kg <= 5) ? 60 : (kg <= 15 ? 100 : 160);
    else if (zone == 2) base = (kg <= 5) ? 90 : (kg <= 15 ? 150 : 230);
    else base = (kg <= 5) ? 130 : (kg <= 15 ? 210 : 320);
    if (express == 1) base += (kg <= 10) ? 50 : 90;
    std::cout << base << "\\n";
    return 0;
}
`,
  "scholarship-tier-evaluator": `#include <iostream>
int main() {
    int gwa, units, hasFailing, need;
    if (!(std::cin >> gwa >> units >> hasFailing >> need)) return 0;
    if (hasFailing == 1 || units < 15) std::cout << "INELIGIBLE\\n";
    else if (gwa <= 125 && units >= 18) std::cout << "PRESIDENTS_LIST\\n";
    else if (gwa <= 150) std::cout << (need == 1 ? "FULL_GRANT\\n" : "DEANS_LIST\\n");
    else if (gwa <= 200 && need == 1) std::cout << "NEED_AID\\n";
    else std::cout << "STANDARD\\n";
    return 0;
}
`,

  // ===== Lesson 7: Iteration (12) =====
  "range-multiple-sum": `#include <iostream>
int main() {
    long long L, R, k;
    if (!(std::cin >> L >> R >> k)) return 0;
    long long count = 0, sum = 0;
    for (long long x = L; x <= R; ++x) {
        if (x % k == 0) {
            ++count;
            sum += x;
        }
    }
    std::cout << count << " " << sum << "\\n";
    return 0;
}
`,
  "digit-sum-and-reverse": `#include <iostream>
int main() {
    long long n;
    if (!(std::cin >> n)) return 0;
    long long digits = 0, sum = 0, rev = 0;
    do {
        long long d = n % 10;
        ++digits;
        sum += d;
        rev = rev * 10 + d;
        n /= 10;
    } while (n > 0);
    std::cout << digits << " " << sum << " " << rev << "\\n";
    return 0;
}
`,
  "sentinel-expense-total": `#include <iostream>
int main() {
    long long v, count = 0, sum = 0, maxVal = 0;
    while (std::cin >> v && v != 0) {
        ++count;
        sum += v;
        if (v > maxVal) maxVal = v;
    }
    std::cout << count << " " << sum << " " << maxVal << "\\n";
    return 0;
}
`,
  "halving-steps-counter": `#include <iostream>
int main() {
    long long n;
    if (!(std::cin >> n)) return 0;
    long long steps = 0;
    do {
        n /= 2;
        ++steps;
    } while (n > 1);
    std::cout << steps << " " << n << "\\n";
    return 0;
}
`,
  "streak-power-table": `#include <iostream>
int main() {
    int n;
    long long goal;
    if (!(std::cin >> n >> goal)) return 0;
    long long total = 0;
    int qualified = 0, current = 0, best = 0;
    for (int i = 0; i < n; ++i) {
        long long m;
        std::cin >> m;
        total += m;
        if (m >= goal) {
            ++qualified;
            ++current;
            if (current > best) best = current;
        } else {
            current = 0;
        }
    }
    std::cout << total << " " << qualified << " " << best << "\\n";
    return 0;
}
`,
  "skip-noisy-readings": `#include <iostream>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    long long count = 0, sum = 0;
    for (int i = 0; i < n; ++i) {
        long long v;
        std::cin >> v;
        if (v < 0 || v > 100) continue;
        ++count;
        sum += v;
    }
    std::cout << count << " " << sum << "\\n";
    return 0;
}
`,
  "step-stair-blueprint": `#include <iostream>
int main() {
    int h;
    if (!(std::cin >> h)) return 0;
    for (int r = 1; r <= h; ++r) {
        for (int s = 0; s < h - r; ++s) std::cout << ' ';
        for (int k = 0; k < r; ++k) std::cout << '#';
        std::cout << '\\n';
    }
    return 0;
}
`,
  "hollow-banner-box": `#include <iostream>
int main() {
    int R, C;
    if (!(std::cin >> R >> C)) return 0;
    for (int r = 0; r < R; ++r) {
        for (int c = 0; c < C; ++c) {
            if (r == 0 || r == R - 1 || c == 0 || c == C - 1) std::cout << '*';
            else std::cout << '.';
        }
        std::cout << '\\n';
    }
    return 0;
}
`,
  "budget-cap-stop": `#include <iostream>
int main() {
    int n;
    long long budget;
    if (!(std::cin >> n >> budget)) return 0;
    int bought = 0;
    long long spent = 0;
    for (int i = 0; i < n; ++i) {
        long long price;
        std::cin >> price;
        if (spent + price > budget) break;
        spent += price;
        ++bought;
    }
    std::cout << bought << " " << spent << " " << (budget - spent) << "\\n";
    return 0;
}
`,
  "prime-range-counter": `#include <iostream>
int main() {
    long long L, R;
    if (!(std::cin >> L >> R)) return 0;
    long long count = 0, sum = 0;
    long long start = L < 2 ? 2 : L;
    for (long long x = start; x <= R; ++x) {
        bool prime = true;
        for (long long d = 2; d * d <= x; ++d) {
            if (x % d == 0) {
                prime = false;
                break;
            }
        }
        if (prime) {
            ++count;
            sum += x;
        }
    }
    std::cout << count << " " << sum << "\\n";
    return 0;
}
`,
  "number-triangle-pyramid": `#include <iostream>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    for (int r = 1; r <= n; ++r) {
        for (int c = 1; c <= r; ++c) {
            if (c > 1) std::cout << ' ';
            std::cout << c;
        }
        for (int c = r - 1; c >= 1; --c) {
            std::cout << ' ' << c;
        }
        std::cout << '\\n';
    }
    return 0;
}
`,
  "checkerboard-grid-render": `#include <iostream>
int main() {
    int R, C;
    if (!(std::cin >> R >> C)) return 0;
    int hashes = 0;
    for (int r = 0; r < R; ++r) {
        for (int c = 0; c < C; ++c) {
            if ((r + c) % 2 == 0) {
                std::cout << '#';
                ++hashes;
            } else {
                std::cout << '.';
            }
        }
        std::cout << '\\n';
    }
    std::cout << hashes << "\\n";
    return 0;
}
`,

  // ===== Lesson 8: Arrays (12) =====
  "array-reverse-printer": `#include <iostream>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    long long arr[1005];
    long long evenSum = 0;
    for (int i = 0; i < n; ++i) {
        std::cin >> arr[i];
        if (i % 2 == 0) evenSum += arr[i];
    }
    for (int i = n - 1; i >= 0; --i) {
        if (i < n - 1) std::cout << ' ';
        std::cout << arr[i];
    }
    std::cout << "\\n" << evenSum << "\\n";
    return 0;
}
`,
  "target-index-finder": `#include <iostream>
int main() {
    int n;
    long long target;
    if (!(std::cin >> n >> target)) return 0;
    long long arr[1005];
    int first = -1, last = -1, count = 0;
    for (int i = 0; i < n; ++i) {
        std::cin >> arr[i];
        if (arr[i] == target) {
            if (first == -1) first = i;
            last = i;
            ++count;
        }
    }
    std::cout << first << " " << last << " " << count << "\\n";
    return 0;
}
`,
  "score-above-average": `#include <iostream>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    long long arr[1005];
    long long sum = 0;
    for (int i = 0; i < n; ++i) {
        std::cin >> arr[i];
        sum += arr[i];
    }
    long long minVal = arr[0], maxVal = arr[0];
    int above = 0;
    for (int i = 0; i < n; ++i) {
        if (arr[i] < minVal) minVal = arr[i];
        if (arr[i] > maxVal) maxVal = arr[i];
        if (arr[i] * n > sum) ++above;
    }
    std::cout << above << " " << minVal << " " << maxVal << "\\n";
    return 0;
}
`,
  "shelf-left-shift": `#include <iostream>
int main() {
    int n;
    long long k;
    if (!(std::cin >> n >> k)) return 0;
    long long arr[1005];
    for (int i = 0; i < n; ++i) std::cin >> arr[i];
    int shift = static_cast<int>(k % n);
    for (int i = 0; i < n; ++i) {
        if (i > 0) std::cout << ' ';
        std::cout << arr[(i + shift) % n];
    }
    std::cout << "\\n";
    return 0;
}
`,
  "sensor-spike-filter": `#include <iostream>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    long long arr[1005];
    for (int i = 0; i < n; ++i) std::cin >> arr[i];
    int count = 0;
    for (int i = 1; i < n - 1; ++i) {
        if (arr[i] > arr[i - 1] && arr[i] > arr[i + 1]) {
            if (count > 0) std::cout << ' ';
            std::cout << i;
            ++count;
        }
    }
    if (count == 0) std::cout << "NONE";
    std::cout << "\\n";
    return 0;
}
`,
  "second-largest-distinct": `#include <iostream>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    long long arr[1005];
    for (int i = 0; i < n; ++i) std::cin >> arr[i];
    long long maxVal = arr[0];
    for (int i = 1; i < n; ++i) {
        if (arr[i] > maxVal) maxVal = arr[i];
    }
    bool found = false;
    long long second = 0;
    for (int i = 0; i < n; ++i) {
        if (arr[i] < maxVal && (!found || arr[i] > second)) {
            second = arr[i];
            found = true;
        }
    }
    if (!found) std::cout << maxVal << " NONE\\n";
    else std::cout << maxVal << " " << second << "\\n";
    return 0;
}
`,
  "prefix-running-totals": `#include <iostream>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    long long arr[1005], prefix[1005];
    long long running = 0, bestVal = 0;
    int bestIdx = 0;
    for (int i = 0; i < n; ++i) {
        std::cin >> arr[i];
        running += arr[i];
        prefix[i] = running;
        if (i == 0 || running > bestVal) {
            bestVal = running;
            bestIdx = i;
        }
    }
    for (int i = 0; i < n; ++i) {
        if (i > 0) std::cout << ' ';
        std::cout << prefix[i];
    }
    std::cout << "\\n" << bestVal << " " << bestIdx << "\\n";
    return 0;
}
`,
  "adjacent-diff-peaks": `#include <iostream>
#include <cmath>
int main() {
    int n;
    if (!(std::cin >> n)) return 0;
    long long arr[1005];
    for (int i = 0; i < n; ++i) std::cin >> arr[i];
    long long maxJump = -1;
    int jumpIdx = 1, upSteps = 0;
    for (int i = 1; i < n; ++i) {
        long long diff = std::abs(arr[i] - arr[i - 1]);
        if (diff > maxJump) {
            maxJump = diff;
            jumpIdx = i;
        }
        if (arr[i] > arr[i - 1]) ++upSteps;
    }
    std::cout << maxJump << " " << jumpIdx << " " << upSteps << "\\n";
    return 0;
}
`,
  "matrix-row-col-sums": `#include <iostream>
int main() {
    int R, C;
    if (!(std::cin >> R >> C)) return 0;
    long long rowSums[55] = {0}, colSums[55] = {0};
    for (int r = 0; r < R; ++r) {
        for (int c = 0; c < C; ++c) {
            long long v;
            std::cin >> v;
            rowSums[r] += v;
            colSums[c] += v;
        }
    }
    for (int r = 0; r < R; ++r) {
        if (r > 0) std::cout << ' ';
        std::cout << rowSums[r];
    }
    std::cout << "\\n";
    for (int c = 0; c < C; ++c) {
        if (c > 0) std::cout << ' ';
        std::cout << colSums[c];
    }
    std::cout << "\\n";
    return 0;
}
`,
  "matrix-diagonal-balance": `#include <iostream>
#include <cmath>
int main() {
    int N;
    if (!(std::cin >> N)) return 0;
    long long primary = 0, secondary = 0;
    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            long long v;
            std::cin >> v;
            if (r == c) primary += v;
            if (r + c == N - 1) secondary += v;
        }
    }
    std::cout << primary << " " << secondary << " " << std::abs(primary - secondary) << "\\n";
    return 0;
}
`,
  "matrix-transpose-view": `#include <iostream>
int main() {
    int R, C;
    if (!(std::cin >> R >> C)) return 0;
    long long grid[55][55];
    for (int r = 0; r < R; ++r)
        for (int c = 0; c < C; ++c)
            std::cin >> grid[r][c];
    for (int c = 0; c < C; ++c) {
        for (int r = 0; r < R; ++r) {
            if (r > 0) std::cout << ' ';
            std::cout << grid[r][c];
        }
        std::cout << "\\n";
    }
    return 0;
}
`,
  "matrix-saddle-count": `#include <iostream>
int main() {
    int R, C;
    if (!(std::cin >> R >> C)) return 0;
    long long grid[55][55], rowMax[55], colMin[55];
    for (int r = 0; r < R; ++r) {
        for (int c = 0; c < C; ++c) {
            std::cin >> grid[r][c];
            if (c == 0 || grid[r][c] > rowMax[r]) rowMax[r] = grid[r][c];
            if (r == 0 || grid[r][c] < colMin[c]) colMin[c] = grid[r][c];
        }
    }
    int count = 0;
    long long sum = 0;
    for (int r = 0; r < R; ++r) {
        for (int c = 0; c < C; ++c) {
            if (grid[r][c] == rowMax[r] && grid[r][c] == colMin[c]) {
                ++count;
                sum += grid[r][c];
            }
        }
    }
    std::cout << count << " " << sum << "\\n";
    return 0;
}
`,
};
