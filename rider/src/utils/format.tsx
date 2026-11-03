// Turns a money value like "2400.00" into "KSh 2,400". Prisma sends Decimal columns as strings.
export function formatKsh(value: string | number): string {
    const rounded = Math.round(Number(value));                // text -> number -> whole shillings
    if (Number.isNaN(rounded)) return "KSh 0";                // bad input shows zero instead of "NaN"
    // the regex inserts a comma before every group of three digits, counting from the right
    return `KSh ${String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}