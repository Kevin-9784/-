-- Circuit metadata shown in the paddock hub and on the circuit intro screen.

local TrackInfo = {}

TrackInfo.list = {
	{
		id = "albert-park",
		name = "Albert Park",
		fullName = "Albert Park Circuit",
		country = "Australia",
		city = "Melbourne",
		turns = 14,
		firstGp = 1996,
		direction = "Clockwise",
		colors = { Color3.fromRGB(0, 132, 61), Color3.fromRGB(255, 205, 0) },
		blurb = "Fast, flowing park circuit around the lake, in its current layout with the Turn 9-10 chicane removed. The walls are close, so be precise.",
	},
	{
		id = "monza",
		name = "Monza",
		fullName = "Autodromo Nazionale Monza",
		country = "Italy",
		city = "Monza",
		turns = 11,
		firstGp = 1950,
		direction = "Clockwise",
		colors = { Color3.fromRGB(0, 146, 70), Color3.fromRGB(206, 43, 55) },
		blurb = "The Temple of Speed. Long straights through the royal park, the Rettifilo and Roggia chicanes, Lesmo, Ascari and the Parabolica.",
	},
	{
		id = "cota",
		name = "COTA",
		fullName = "Circuit of the Americas",
		country = "United States",
		city = "Austin, Texas",
		turns = 20,
		firstGp = 2012,
		direction = "Anti-clockwise",
		colors = { Color3.fromRGB(178, 34, 52), Color3.fromRGB(60, 59, 110) },
		blurb = "Climb the steep hill to the Turn 1 hairpin, then the sweeping esses, the long back straight and the stadium section under the tower.",
	},
	{
		id = "spa",
		name = "Spa-Francorchamps",
		fullName = "Circuit de Spa-Francorchamps",
		country = "Belgium",
		city = "Stavelot",
		turns = 19,
		firstGp = 1950,
		direction = "Clockwise",
		colors = { Color3.fromRGB(253, 218, 36), Color3.fromRGB(239, 51, 64) },
		blurb = "Seven kilometres through the Ardennes. Plunge down to Eau Rouge, up Raidillon and the Kemmel straight, then Pouhon and Blanchimont.",
	},
}

TrackInfo.byId = {}
for _, t in TrackInfo.list do
	TrackInfo.byId[t.id] = t
end

return TrackInfo
