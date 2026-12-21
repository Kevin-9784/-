-- Small text helpers shared by the HUD and the paddock boards.

local Format = {}

--- 83.456 -> "1:23.456"; sign = true gives "+0.123" / "-0.123" deltas.
function Format.time(t: number?, sign: boolean?): string
	if t == nil or t ~= t or t == math.huge or t == -math.huge then
		return "--:--.---"
	end
	local neg = t < 0
	local a = math.abs(t)
	local m = math.floor(a / 60)
	local s = a - m * 60
	local str
	if m > 0 then
		str = string.format("%d:%06.3f", m, s)
	else
		str = string.format("%.3f", s)
	end
	if sign then
		return (if neg then "-" else "+") .. str
	end
	if m == 0 then
		str = string.format("0:%06.3f", s)
	end
	return (if neg then "-" else "") .. str
end

function Format.km(metres: number): string
	return string.format("%.3f km", metres / 1000)
end

return Format
