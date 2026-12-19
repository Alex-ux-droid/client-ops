// Віджет Client Ops на головний екран (як у TickTick): зліва місяць, справа задачі на сьогодні.
// Дані: віджет сам тягне GET /api/mobile/widget ключем пристрою, який додаток кладе в App Group (lib/widget.ts).
// Немає мережі — показує останні збережені дані. Тап по дню / задачі відкриває додаток там (clientops://widget?...).
import SwiftUI
import WidgetKit

let appGroup = "group.com.alexbentsa.clientops"

// MARK: - Дані

struct WTask: Codable, Identifiable, Hashable {
  let id: Int
  let title: String
  let time: String?
  let client: String?
  let doing: Bool
  let late: Bool
  let high: Bool
}

struct WDay: Codable, Hashable {
  let n: Int
  let late: Bool
}

struct WData: Codable {
  let today: String // YYYY-MM-DD (Київ)
  let month: String // YYYY-MM
  let tasks: [WTask]
  let total: Int
  let done: Int
  let days: [String: WDay] // "1"…"31"
}

struct Entry: TimelineEntry {
  let date: Date
  let data: WData?
  let signedIn: Bool
}

enum Store {
  static var defaults: UserDefaults? { UserDefaults(suiteName: appGroup) }
  static var token: String? { defaults?.string(forKey: "token") }
  static var api: String { defaults?.string(forKey: "api") ?? "https://2-28-114-219.sslip.io" }
  static func cached() -> WData? {
    guard let s = defaults?.string(forKey: "cache"), let d = s.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(WData.self, from: d)
  }
  static func save(_ raw: Data) {
    if let s = String(data: raw, encoding: .utf8) { defaults?.set(s, forKey: "cache") }
  }
}

func fetchData() async -> WData? {
  guard let token = Store.token, let url = URL(string: Store.api + "/api/mobile/widget") else { return nil }
  var req = URLRequest(url: url, timeoutInterval: 15)
  req.setValue("Device \(token)", forHTTPHeaderField: "Authorization")
  do {
    let (raw, res) = try await URLSession.shared.data(for: req)
    guard (res as? HTTPURLResponse)?.statusCode == 200 else { return nil }
    let d = try JSONDecoder().decode(WData.self, from: raw)
    Store.save(raw)
    return d
  } catch {
    return nil
  }
}

// MARK: - Таймлайн

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: .now, data: .sample, signedIn: true) }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    if context.isPreview { completion(Entry(date: .now, data: Store.cached() ?? .sample, signedIn: true)); return }
    Task { completion(Entry(date: .now, data: await fetchData() ?? Store.cached(), signedIn: Store.token != nil)) }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    Task {
      let data = await fetchData() ?? Store.cached()
      let entry = Entry(date: .now, data: data, signedIn: Store.token != nil)
      // Оновлення раз на 15 хв (iOS може рідше) і одразу після півночі — новий «сьогодні».
      let cal = Calendar.current
      let midnight = cal.startOfDay(for: cal.date(byAdding: .day, value: 1, to: .now)!).addingTimeInterval(60)
      let next = min(Date.now.addingTimeInterval(15 * 60), midnight)
      completion(Timeline(entries: [entry], policy: .after(next)))
    }
  }
}

// MARK: - Кольори (білий + темний асфальт; зелений = зроблено, червоний = прострочено)

enum C {
  static let bg = Color(red: 0.094, green: 0.098, blue: 0.106) // #18191B — як блоки в додатку
  static let text = Color.white
  static let dim = Color.white.opacity(0.45)
  static let faint = Color.white.opacity(0.25)
  static let line = Color.white.opacity(0.10)
  static let ok = Color(red: 0.20, green: 0.78, blue: 0.40)
  static let bad = Color(red: 1.0, green: 0.30, blue: 0.27)
}

// MARK: - Календар

struct MonthView: View {
  let data: WData?
  var compact = false

  private var cal: Calendar {
    var c = Calendar(identifier: .gregorian)
    c.firstWeekday = 2 // понеділок
    c.locale = Locale(identifier: "uk_UA")
    return c
  }

  private var monthStart: Date {
    let f = DateFormatter()
    f.dateFormat = "yyyy-MM"
    f.timeZone = .current
    return (data.flatMap { f.date(from: $0.month) }) ?? cal.date(from: cal.dateComponents([.year, .month], from: .now))!
  }

  private var todayDay: Int? {
    guard let d = data else { return cal.component(.day, from: .now) }
    return d.today.hasPrefix(d.month) ? Int(d.today.suffix(2)) : nil
  }

  private var title: String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "uk_UA")
    f.dateFormat = "LLLL"
    return f.string(from: monthStart).capitalized
  }

  // Клітинки: nil — порожньо до 1-го числа.
  private var cells: [Int?] {
    let first = cal.component(.weekday, from: monthStart) // 1 = неділя
    let offset = (first - cal.firstWeekday + 7) % 7
    let count = cal.range(of: .day, in: .month, for: monthStart)?.count ?? 30
    return Array(repeating: nil, count: offset) + (1...count).map { Optional($0) }
  }

  private func dayURL(_ d: Int) -> URL {
    let comps = cal.dateComponents([.year, .month], from: monthStart)
    let s = String(format: "%04d-%02d-%02d", comps.year ?? 2026, comps.month ?? 1, d)
    return URL(string: "clientops://widget?day=\(s)")!
  }

  var body: some View {
    let weeks = stride(from: 0, to: cells.count, by: 7).map { Array(cells[$0..<min($0 + 7, cells.count)]) }
    VStack(alignment: .leading, spacing: compact ? 2 : 4) {
      Text(title)
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(C.text)
        .padding(.leading, 2)
        .padding(.bottom, 1)
      HStack(spacing: 0) {
        ForEach(Array(["П", "В", "С", "Ч", "П", "С", "Н"].enumerated()), id: \.offset) { i, s in
          Text(s).font(.system(size: 9, weight: .medium))
            .foregroundStyle(i >= 5 ? C.faint : C.dim)
            .frame(maxWidth: .infinity)
        }
      }
      ForEach(Array(weeks.enumerated()), id: \.offset) { _, week in
        HStack(spacing: 0) {
          ForEach(0..<7, id: \.self) { i in
            let d = i < week.count ? week[i] : nil
            if let d { dayCell(d, weekend: i >= 5) } else { Color.clear.frame(maxWidth: .infinity) }
          }
        }
        .frame(maxHeight: .infinity)
      }
    }
  }

  @ViewBuilder
  private func dayCell(_ d: Int, weekend: Bool) -> some View {
    let isToday = d == todayDay
    let mark = data?.days[String(d)]
    Link(destination: dayURL(d)) {
      ZStack {
        if isToday { Circle().fill(Color.white).frame(width: 19, height: 19) }
        Text("\(d)")
          .font(.system(size: 10.5, weight: isToday ? .bold : .medium))
          .foregroundStyle(isToday ? C.bg : (weekend ? C.dim : C.text))
        if let mark, mark.n > 0, !isToday {
          Circle().fill(mark.late ? C.bad : C.dim).frame(width: 3, height: 3).offset(y: 8)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}

// MARK: - Задачі на сьогодні

struct TaskRow: View {
  let t: WTask
  var big = false

  var body: some View {
    Link(destination: URL(string: "clientops://widget?task=\(t.id)")!) {
      HStack(alignment: .center, spacing: 7) {
        Circle()
          .strokeBorder(t.late ? C.bad : (t.doing ? C.ok : C.dim), lineWidth: 1.5)
          .background(Circle().fill(t.doing ? C.ok.opacity(0.25) : .clear))
          .frame(width: 13, height: 13)
        VStack(alignment: .leading, spacing: 0) {
          Text(t.title)
            .font(.system(size: big ? 14 : 12.5, weight: .medium))
            .foregroundStyle(C.text)
            .lineLimit(1)
          if big, let c = t.client {
            Text(c).font(.system(size: 11)).foregroundStyle(C.dim).lineLimit(1)
          }
        }
        Spacer(minLength: 2)
        if let time = t.time {
          Text(time).font(.system(size: 11, weight: .medium).monospacedDigit()).foregroundStyle(t.late ? C.bad : C.dim)
        } else if t.late {
          Text("!").font(.system(size: 12, weight: .bold)).foregroundStyle(C.bad)
        }
      }
    }
  }
}

struct TodayList: View {
  let data: WData?
  let signedIn: Bool
  let limit: Int
  var big = false

  var body: some View {
    VStack(alignment: .leading, spacing: big ? 9 : 6) {
      HStack(alignment: .firstTextBaseline) {
        Text("Сьогодні").font(.system(size: 13, weight: .semibold)).foregroundStyle(C.text)
        Spacer()
        if let d = data, d.done > 0 {
          Text("✓ \(d.done)").font(.system(size: 11, weight: .semibold)).foregroundStyle(C.ok)
        }
        if let d = data, d.total > 0 {
          Text("\(d.total)").font(.system(size: 11, weight: .semibold)).foregroundStyle(C.dim)
        }
      }
      if !signedIn {
        Spacer()
        Text("Відкрий Client Ops і увійди").font(.system(size: 12)).foregroundStyle(C.dim)
        Spacer()
      } else if let d = data, !d.tasks.isEmpty {
        ForEach(d.tasks.prefix(limit)) { TaskRow(t: $0, big: big) }
        if d.total > limit {
          Text("ще \(d.total - limit)").font(.system(size: 11)).foregroundStyle(C.dim).padding(.leading, 20)
        }
        Spacer(minLength: 0)
      } else if data != nil {
        Spacer()
        HStack(spacing: 6) {
          Image(systemName: "checkmark.circle.fill").foregroundStyle(C.ok)
          Text("На сьогодні все").font(.system(size: 12.5, weight: .medium)).foregroundStyle(C.text)
        }
        Spacer()
      } else {
        Spacer()
        Text("Немає звʼязку").font(.system(size: 12)).foregroundStyle(C.dim)
        Spacer()
      }
    }
  }
}

// MARK: - Розміри

struct WidgetView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry

  var body: some View {
    Group {
      switch family {
      case .systemSmall:
        TodayList(data: entry.data, signedIn: entry.signedIn, limit: 4)
      case .systemLarge:
        VStack(spacing: 12) {
          MonthView(data: entry.data).frame(height: 150)
          Rectangle().fill(C.line).frame(height: 1)
          TodayList(data: entry.data, signedIn: entry.signedIn, limit: 6, big: true)
        }
      default: // medium — як у TickTick
        HStack(spacing: 14) {
          MonthView(data: entry.data, compact: true).frame(maxWidth: .infinity)
          Rectangle().fill(C.line).frame(width: 1)
          TodayList(data: entry.data, signedIn: entry.signedIn, limit: 5).frame(maxWidth: .infinity)
        }
      }
    }
    .containerBackground(for: .widget) { C.bg }
    .widgetURL(URL(string: "clientops://widget"))
  }
}

struct ClientOpsWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ClientOpsWidget", provider: Provider()) { WidgetView(entry: $0) }
      .configurationDisplayName("Client Ops")
      .description("Місяць і задачі на сьогодні")
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

@main
struct ClientOpsWidgets: WidgetBundle {
  var body: some Widget { ClientOpsWidget() }
}

// MARK: - Приклад для превʼю в галереї віджетів

extension WData {
  static var sample: WData {
    let f = DateFormatter()
    f.dateFormat = "yyyy-MM-dd"
    let today = f.string(from: .now)
    return WData(
      today: today, month: String(today.prefix(7)),
      tasks: [
        WTask(id: 1, title: "Звіт по рекламі", time: "10:00", client: nil, doing: true, late: false, high: true),
        WTask(id: 2, title: "Дзвінок клієнту", time: "14:30", client: nil, doing: false, late: false, high: false),
        WTask(id: 3, title: "Правки на сайті", time: nil, client: nil, doing: false, late: true, high: false),
      ],
      total: 3, done: 2, days: [:])
  }
}
