// 🌅 153 확언 위젯 — 잠금화면(시계 아래) · 홈 화면 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 2단계)
//   예씨의 '폰을 볼 때마다 확언' 자리를 아이폰에서는 위젯으로 — 잠금화면에 늘 떠 있다.
//   앱(마이복서153)이 공유 키체인에 넣어 둔 위젯 열쇠 · 주소 · 공개 키로 DB affirm_widget 을 불러온다.
//   한 시간마다 다음 확언(6시 이전 = 칸 1 = 앱 「오늘의 확언」 · 7시 = 칸 2 …) · 자정이 지나면 내일 칸.
//   누르면 앱의 153마인드셋 확언 칸으로. 로그인 정보는 쓰지 않는다(열쇠는 확언 읽기만 · 앱에서 다시 만들면 바로 막힘).
//   테마(밤하늘 · 새벽 · 153 민트 · 라벤더 · 하늘 · 화이트 · 동물 6종)는 앱에서 고른 것을 따른다(서버 affirm_settings.theme).

import WidgetKit
import SwiftUI
import Security

// MARK: - 공유 키체인 (앱의 AffirmWidgetPlugin 이 넣는다)

enum AffirmKeychain {
    static let service = "kr.boxing153.myboxer.affirm"

    /// Info.plist AffirmKeychainGroup = $(AppIdentifierPrefix)kr.boxing153.myboxer.shared — 서명 없는 빌드는 앞자리가 비어 쓰지 않는다
    static var group: String? {
        guard let g = Bundle.main.object(forInfoDictionaryKey: "AffirmKeychainGroup") as? String,
              !g.isEmpty, !g.contains("$("), !g.hasPrefix(".") else { return nil }
        return g
    }

    static func read(_ account: String) -> String? {
        var q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        if let g = group { q[kSecAttrAccessGroup as String] = g }
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
}

// MARK: - 서버 답 (DB affirm_widget)

struct AffirmLine: Codable {
    let slot: Int
    let id: String
    let text: String
    let label: String
}

struct AffirmPayload: Codable {
    let ok: Bool
    let day: String?
    let theme: String?
    let list: [AffirmLine]?
    let nextDay: String?
    let next: [AffirmLine]?

    enum CodingKeys: String, CodingKey {
        case ok, day, theme, list, next
        case nextDay = "next_day"
    }
}

enum AffirmAPI {
    private static let cacheKey = "affirm.widget.cache"

    /// 열쇠가 없으면 nil(앱에서 확언 칸을 한 번 열어야 함) · 인터넷이 안 되면 마지막에 받은 것
    static func load(_ done: @escaping (AffirmPayload?) -> Void) {
        guard let token = AffirmKeychain.read("token"),
              let base = AffirmKeychain.read("url"),
              let key = AffirmKeychain.read("key"),
              let url = URL(string: base + "/rest/v1/rpc/affirm_widget") else {
            UserDefaults.standard.removeObject(forKey: cacheKey)
            done(nil)
            return
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(key, forHTTPHeaderField: "apikey")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["p_token": token, "p_n": 24])
        URLSession.shared.dataTask(with: req) { data, _, _ in
            guard let data = data, let p = try? JSONDecoder().decode(AffirmPayload.self, from: data) else {
                done(cached())
                return
            }
            if p.ok {
                UserDefaults.standard.set(data, forKey: cacheKey)
                done(p)
            } else {
                // 열쇠가 바뀌었거나 막힘 — 옛 글을 보여 주지 않는다
                UserDefaults.standard.removeObject(forKey: cacheKey)
                done(nil)
            }
        }.resume()
    }

    static func cached() -> AffirmPayload? {
        guard let d = UserDefaults.standard.data(forKey: cacheKey) else { return nil }
        return try? JSONDecoder().decode(AffirmPayload.self, from: d)
    }
}

// MARK: - 시간 (한국 시각)

enum KST {
    static let zone = TimeZone(identifier: "Asia/Seoul") ?? .current

    static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zone
        return c
    }

    static func day(_ d: Date) -> String {
        let f = DateFormatter()
        f.calendar = calendar
        f.timeZone = zone
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }

    static func hour(_ d: Date) -> Int { calendar.component(.hour, from: d) }

    static func startOfHour(_ d: Date) -> Date { calendar.dateInterval(of: .hour, for: d)?.start ?? d }

    static func nextMidnight(_ d: Date) -> Date {
        calendar.nextDate(after: d, matching: DateComponents(hour: 0, minute: 0, second: 0), matchingPolicy: .nextTime)
            ?? d.addingTimeInterval(86_400)
    }
}

// MARK: - 위젯 줄

struct AffirmEntry: TimelineEntry {
    let date: Date
    let text: String
    let label: String
    let theme: String

    static let sample = AffirmEntry(date: Date(), text: "나는 어제보다 한 걸음 더 나아간 사람이다.", label: "오늘의 확언", theme: "night")

    static func needSetup(_ d: Date = Date()) -> AffirmEntry {
        AffirmEntry(date: d, text: "마이복서153 앱에서 확언 칸을 한 번 열어 주세요", label: "153 확언", theme: "night")
    }
}

enum AffirmTimeline {
    /// 그날의 칸 목록 — 오늘 것 또는 (자정이 지난 뒤) 내일 것
    static func lines(for day: String, _ p: AffirmPayload) -> [AffirmLine]? {
        if p.day == day, let l = p.list, !l.isEmpty { return l }
        if p.nextDay == day, let l = p.next, !l.isEmpty { return l }
        return nil
    }

    static func pick(_ lines: [AffirmLine], slot: Int) -> AffirmLine {
        lines.first(where: { $0.slot == slot }) ?? lines[(max(slot, 1) - 1) % lines.count]
    }

    /// 6시 이전 = 칸 1 · 7시 = 칸 2 … 23시 = 칸 18
    static func slot(at d: Date) -> Int { max(1, KST.hour(d) - 5) }

    static func entries(_ p: AffirmPayload, now: Date) -> [AffirmEntry] {
        let theme = p.theme ?? "night"
        var out: [AffirmEntry] = []
        var t = now
        let end = KST.nextMidnight(now).addingTimeInterval(3_600)
        while t < end {
            if let ls = lines(for: KST.day(t), p) {
                let l = pick(ls, slot: slot(at: t))
                out.append(AffirmEntry(date: t, text: l.text, label: l.label, theme: theme))
            }
            t = KST.startOfHour(t).addingTimeInterval(3_600)
        }
        // 날짜가 맞는 목록이 없으면(오래된 기억) 받은 목록의 첫 줄이라도
        if out.isEmpty, let first = (p.list ?? p.next)?.first {
            out.append(AffirmEntry(date: now, text: first.text, label: first.label, theme: theme))
        }
        return out
    }
}

struct AffirmProvider: TimelineProvider {
    func placeholder(in context: Context) -> AffirmEntry { .sample }

    func getSnapshot(in context: Context, completion: @escaping (AffirmEntry) -> Void) {
        if context.isPreview {
            completion(.sample)
            return
        }
        AffirmAPI.load { p in
            completion(p.flatMap { AffirmTimeline.entries($0, now: Date()).first } ?? .needSetup())
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<AffirmEntry>) -> Void) {
        let now = Date()
        AffirmAPI.load { p in
            guard let p = p else {
                completion(Timeline(entries: [AffirmEntry.needSetup(now)], policy: .after(now.addingTimeInterval(3_600))))
                return
            }
            let es = AffirmTimeline.entries(p, now: now)
            // 4시간마다 새로 받기 · 자정 직후에도
            let refresh = min(now.addingTimeInterval(4 * 3_600), KST.nextMidnight(now).addingTimeInterval(120))
            completion(Timeline(entries: es.isEmpty ? [AffirmEntry.needSetup(now)] : es, policy: .after(refresh)))
        }
    }
}

// MARK: - 테마 (웹 lib/affirm153 AFFIRM_THEMES 와 같은 색)

func affirmHex(_ v: UInt32) -> Color {
    Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
}

struct AffirmPalette {
    let top: Color
    let bottom: Color
    let ink: Color
    let sub: Color
    let accent: Color
    let animal: String?

    static func dark(_ top: UInt32, _ bottom: UInt32) -> AffirmPalette {
        AffirmPalette(top: affirmHex(top), bottom: affirmHex(bottom), ink: .white, sub: Color.white.opacity(0.72), accent: affirmHex(0xFCD34D), animal: nil)
    }

    static func light(_ top: UInt32, _ bottom: UInt32, animal: String? = nil) -> AffirmPalette {
        AffirmPalette(top: affirmHex(top), bottom: affirmHex(bottom), ink: affirmHex(0x191F28), sub: affirmHex(0x6B7684), accent: affirmHex(0x1FA383), animal: animal)
    }

    static func of(_ key: String) -> AffirmPalette {
        switch key {
        case "dawn": return dark(0xF97316, 0x4C1D95)
        case "mint": return dark(0x29C39C, 0x0F4C5C)
        case "lavender": return light(0xEDE9FE, 0xA78BFA)
        case "sky": return light(0xE0F2FE, 0x7DD3FC)
        case "white": return light(0xFFFFFF, 0xEEF1F4)
        case "puppy": return light(0xFFEFE2, 0xFFD9C2, animal: "animal_puppy")
        case "kitty": return light(0xFDEBF3, 0xF9CFE3, animal: "animal_kitty")
        case "bunny": return light(0xE3FBEA, 0xBFF2D0, animal: "animal_bunny")
        case "bear": return light(0xFFF6D9, 0xFCE3A6, animal: "animal_bear")
        case "panda": return light(0xF0FAE0, 0xD4F0B0, animal: "animal_panda")
        case "chick": return light(0xE6F5FE, 0xBFE6FB, animal: "animal_chick")
        default: return dark(0x070B1A, 0x1E2A55)
        }
    }

    var gradient: LinearGradient {
        LinearGradient(colors: [top, bottom], startPoint: .top, endPoint: .bottom)
    }
}

// MARK: - 그림

extension View {
    /// iOS 17 은 위젯 배경을 containerBackground 로 줘야 한다(없으면 '배경을 넣어 주세요' 판이 뜸) · iOS 16 은 그냥 배경
    @ViewBuilder
    func affirmContainer<B: View>(pad: Bool, @ViewBuilder _ background: () -> B) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            self.containerBackground(for: .widget, content: background)
        } else if pad {
            self.padding(14).background(background())
        } else {
            self.background(background())
        }
    }
}

struct AffirmWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: AffirmEntry

    var body: some View {
        let pal = AffirmPalette.of(entry.theme)
        switch family {
        case .accessoryInline:
            Text(entry.text)
                .affirmContainer(pad: false) { Color.clear }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.label)
                    .font(.system(size: 11, weight: .bold))
                    .widgetAccentable()
                Text(entry.text)
                    .font(.system(size: 14, weight: .semibold))
                    .lineLimit(3)
                    .minimumScaleFactor(0.75)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .affirmContainer(pad: false) { Color.clear }
        case .systemMedium:
            HStack(alignment: .center, spacing: 10) {
                textBlock(pal, size: 17, lines: 4)
                if let a = pal.animal {
                    Image(a).resizable().scaledToFit().frame(width: 88)
                }
            }
            .affirmContainer(pad: true) { pal.gradient }
        default:
            ZStack(alignment: .bottomTrailing) {
                textBlock(pal, size: 15, lines: 5)
                if let a = pal.animal {
                    Image(a).resizable().scaledToFit().frame(width: 42)
                }
            }
            .affirmContainer(pad: true) { pal.gradient }
        }
    }

    private func textBlock(_ pal: AffirmPalette, size: CGFloat, lines: Int) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(entry.label)
                .font(.system(size: 11, weight: .bold))
                .foregroundColor(pal.accent)
            Text(entry.text)
                .font(.system(size: size, weight: .heavy))
                .foregroundColor(pal.ink)
                .lineLimit(lines)
                .minimumScaleFactor(0.7)
            Spacer(minLength: 0)
            Text("MY BOXER 153")
                .font(.system(size: 9, weight: .semibold))
                .foregroundColor(pal.sub)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

// MARK: - 위젯

struct AffirmWidget: Widget {
    let kind = "AffirmWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: AffirmProvider()) { entry in
            AffirmWidgetView(entry: entry)
                .widgetURL(URL(string: "https://myboxer153.com/myboxer/visualization?affirm=1"))
        }
        .configurationDisplayName("153 확언")
        .description("오늘의 확언을 잠금화면과 홈 화면에서 봐요")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct AffirmWidgetBundle: WidgetBundle {
    var body: some Widget {
        AffirmWidget()
    }
}
