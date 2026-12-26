import SwiftUI
import Charts

// Storage and rendering boundaries only. The submitted report, reducer, date helpers,
// chart aggregation, and Kimai records are compiled as real Swift source.
public protocol TableProtocol: Codable, Identifiable where ID == Int {}
struct DatabaseChange {}

public protocol Reducer {
    associatedtype State
    associatedtype Action
    func reduce(_ state: inout State, _ action: Action) -> Effect<Action>
}

public enum Effect<Action> { case none }

struct ReportHeaderView: View {
    init(selectedReportType: Binding<ReportType>, selectedDate: Binding<Date>, selectedProject: Binding<Int?>,
         projects: [KimaiProject], calendarTapped: () -> Void, filterTapped: () -> Void, playTapped: () -> Void) {}
    init(selectedReportType: Binding<ReportType>, selectedDate: Binding<Date>, activeFilterCount: Int,
         filterTapped: () -> Void, playTapped: () -> Void) {}
    var body: some View { EmptyView() }
}

struct ReportSummaryView: View {
    let timesheets: [KimaiTimesheet]
    let cachedTotals: (TimeInterval, Double)
    var body: some View { EmptyView() }
}

struct KimaiTimesheetsListView: View {
    let projects: [KimaiProject]
    let timesheets: [KimaiTimesheet]
    let activities: [KimaiActivity]
    let timesheetChanges: [DatabaseChange]
    let deleteTapped: (KimaiTimesheet) -> Void
    let editTapped: (KimaiTimesheet) -> Void
    var body: some View { EmptyView() }
}

struct ChartPieView: View {
    struct Item { let id: Int; let name: String; let value: Double }
    init(_ data: [Item]) {}
    var body: some View { EmptyView() }
}

enum MyFormatter {
    static func duration(_ seconds: TimeInterval) -> String { String(seconds) }
}

extension Color {
    static let homeCard: Color = .clear
    static let textHeaderSecondary: Color = .secondary
    static let theme: Color = .accentColor
}
