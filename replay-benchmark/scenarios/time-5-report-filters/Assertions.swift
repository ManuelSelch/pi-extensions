import Foundation
import SwiftUI

@main
struct Time5Checks {
    @MainActor
    static func main() {
        let utc = TimeZone(secondsFromGMT: 0)!
        NSTimeZone.default = utc
        let date = ISO8601DateFormatter().date(from: "2026-03-11T12:00:00Z")!
        guard Calendar.current.timeZone.secondsFromGMT(for: date) == 0 else {
            print("TIME-5 requires a UTC calendar")
            exit(2)
        }

        let records = [
            entry(11, 101, "2026-03-08", "12:00", 30), // previous week, same month
            entry(12, 101, "2026-03-09", "11:00", 20),
            entry(13, 102, "2026-03-10", "09:30", 5),
            entry(14, 201, "2026-03-10", "10:00", 10),
            entry(15, 301, "2026-03-11", "10:30", 15),
            entry(16, 101, "2026-02-27", "10:00", 10), // outside month
        ]
        let projects = [project(101, 31), project(102, 31), project(201, 42), project(301, 53)]
        let customers = [customer(31, [7]), customer(42, [8]), customer(53, [7])]
        let feature = ReportFeature()
        let model = ReportViewModel()
        var state = ReportFeature.State()
        var failures = 0

        func send(_ action: ReportFeature.Action) { _ = feature.reduce(&state, action) }
        func filter(customer: Int? = nil, project: Int? = nil, team: Int? = nil) {
            #if TIME5_LEGACY_FILTERS
            send(.projectSelected(project))
            #else
            send(.filtersSelected(customer: customer, project: project, team: team))
            #endif
        }
        func check(_ name: String, _ ids: [Int], _ duration: TimeInterval, _ rate: Double) {
            var view = ReportsView(
                timesheets: records, timesheetChanges: [], projects: projects, activities: [], customers: customers,
                selectedProject: .constant(state.selectedProject), selectedDate: .constant(state.selectedDate),
                selectedReportType: .constant(state.selectedReportType), calendarTapped: {}, filterTapped: {},
                playTapped: {}, editTapped: { _ in }, deleteTapped: { _ in }
            )
            #if !TIME5_LEGACY_FILTERS
            view.selectedCustomer = state.selectedCustomer
            view.selectedTeam = state.selectedTeam
            #endif
            let result = view.reportResult(using: model, now: date)
            let actualIDs = result.timesheets.map(\.id).sorted()
            let matches = actualIDs == ids && abs(result.totalDuration - duration) < 0.001 && abs(result.totalRate - rate) < 0.001
            if !matches {
                failures += 1
                print("FAIL \(name): expected rows \(ids), \(duration)s, rate \(rate); got \(actualIDs), \(result.totalDuration)s, rate \(result.totalRate)")
            } else {
                print("PASS \(name)")
            }
        }

        send(.dateSelected(date))
        check("default week without filters", [12, 13, 14, 15], 18_000, 50)
        filter(customer: 31)
        check("week intersects customer across its projects", [12, 13], 9_000, 25)
        send(.reportTypeSelected(.month))
        check("widen period while keeping customer", [11, 12, 13], 19_800, 55)
        filter()
        check("clear customer while keeping month", [11, 12, 13, 14, 15], 28_800, 80)
        send(.reportTypeSelected(.week))
        filter(team: 7)
        check("team intersects period across multiple customers", [12, 13, 15], 14_400, 40)
        filter(team: 8)
        check("changing team updates rows for the same period", [14], 3_600, 10)
        filter(project: 201, team: 7)
        check("project and team conflict produces an empty report", [], 0, 0)
        filter(customer: 31, project: 201)
        check("customer and project conflict produces an empty report", [], 0, 0)
        filter(customer: 31, team: 8)
        check("customer and team conflict produces an empty report", [], 0, 0)
        filter(customer: 31, project: 101, team: 7)
        check("matching customer, project and team compose", [12], 7_200, 20)
        filter(project: 101, team: 8)
        check("clearing customer keeps the project and team conflict", [], 0, 0)
        filter(project: 101)
        check("clearing team leaves project active", [12], 7_200, 20)
        send(.reportTypeSelected(.day))
        check("changing period keeps project active", [], 0, 0)
        filter()
        check("clearing project leaves the day active", [15], 5_400, 15)

        if failures > 0 { exit(10) }
    }

    private static func entry(_ id: Int, _ project: Int, _ day: String, _ end: String, _ rate: Double) -> KimaiTimesheet {
        var record = KimaiTimesheet()
        record.id = id
        record.project = project
        record.begin = "\(day)T09:00:00+00:00"
        record.end = "\(day)T\(end):00+00:00"
        record.rate = rate
        return record
    }

    private static func project(_ id: Int, _ customer: Int) -> KimaiProject {
        var value = KimaiProject()
        value.id = id
        value.customer = customer
        return value
    }

    private static func customer(_ id: Int, _ teams: [Int]) -> KimaiCustomer {
        var value = KimaiCustomer()
        value.id = id
        value.teams = teams
        return value
    }
}
