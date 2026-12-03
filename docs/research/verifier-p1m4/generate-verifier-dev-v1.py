import math, yaml
g=9.80665
items=[]
def add(track, stem, value, unit):
    items.append({"id": f"v{len(items)+1:02d}", "track": track, "stem": stem, "expect": {"value": float(value), "unit": unit, "rel_tol": 0.001}})
r=math.radians
# kinematics v = u + a t
add("CBSE","A cyclist speeds up uniformly from 4 m/s to 10 m/s in 3 s. Find the acceleration.",2,"m/s^2")
add("JEE_MAIN","A car moving at 15 m/s accelerates at 1.5 m/s^2 for 6 s. Find its final velocity.",15+9,"m/s")
add("NEET_UG","A train starting from rest accelerates at 0.5 m/s^2. Find its velocity after 40 s.",20,"m/s")
add("CBSE","A bike accelerates from 18 km/h to 54 km/h in 8 s. Find its acceleration.",(15-5)/8,"m/s^2")
add("JEE_MAIN","A runner accelerates from rest to 9 m/s at 1.5 m/s^2. How long does it take?",6,"s")
add("CBSE","A bus moving at 12 m/s comes to rest in 6 s. Find its acceleration.",-2,"m/s^2")
add("NEET_UG","A ball starts from rest and accelerates at 3 m/s^2 for 5 s. Find its final velocity.",15,"m/s")
# s = ut + at^2/2
add("CBSE","A car starting from rest accelerates at 2 m/s^2. Find the distance it covers in 7 s.",49,"m")
add("JEE_MAIN","A body has initial velocity 5 m/s and acceleration 2 m/s^2. Find its displacement in 4 s.",5*4+16,"m")
add("NEET_UG","A sprinter starts from rest and accelerates at 2.5 m/s^2. How far does she run in 4 s?",20,"m")
add("CBSE","A body starts from rest with an acceleration of 2 m/s^2. How long does it take to cover 100 m?",10,"s")
add("JEE_MAIN","A body starting from rest covers 64 m in 8 s with uniform acceleration. Find its acceleration.",2,"m/s^2")
add("CBSE","A stone is dropped from rest. How far does it fall in 3 s? Take g = 10 m/s^2.",45,"m")
# v = sqrt(u^2 + 2as)
add("JEE_MAIN","A car starting from rest accelerates at 4 m/s^2. Find its speed after it has travelled 50 m.",20,"m/s")
add("NEET_UG","A body with initial velocity 3 m/s accelerates at 2 m/s^2. Find its velocity after travelling 4 m.",5,"m/s")
add("CBSE","A body starts from rest and accelerates at 8 m/s^2. Find its speed after covering 25 m.",20,"m/s")
# projectile range, time of flight, max height
add("JEE_MAIN","A ball is projected at 40 m/s at 30° to the horizontal. Find its horizontal range. Take g = 10 m/s^2.",1600*math.sin(r(60))/10,"m")
add("JEE_ADV","A projectile is launched at 20 m/s at 45° to the horizontal. Find its range (g = 9.8 m/s^2).",400/9.8,"m")
add("NEET_UG","A ball is thrown at 15 m/s at 60° above the horizontal. Find its time of flight. Take g = 10 m/s^2.",2*15*math.sin(r(60))/10,"s")
add("CBSE","A particle is projected with a speed of 20 m/s at 30° to the horizontal. Find its maximum height. Take g = 10 m/s^2.",400*0.25/20,"m")
add("JEE_MAIN","A stone is thrown at 30 m/s at an angle of 45° to the horizontal. Find the time of flight (g = 9.8 m/s^2).",2*30*math.sin(r(45))/9.8,"s")
add("JEE_ADV","A projectile is fired at 50 m/s at 53° to the horizontal. Find the maximum height reached. Take g = 10 m/s^2.",2500*math.sin(r(53))**2/20,"m")
add("NEET_UG","A ball is projected at 25 m/s at 30° to the horizontal. Find its range.",625*math.sin(r(60))/g,"m")
# F = m a
add("CBSE","Find the force needed to accelerate a 1200 kg car at 2.5 m/s^2.",3000,"N")
add("NEET_UG","A net force of 60 N acts on a 15 kg box. Find its acceleration.",4,"m/s^2")
add("JEE_MAIN","A force of 24 N gives a body an acceleration of 3 m/s^2. Find the mass of the body.",8,"kg")
add("CBSE","A 500 g ball is given an acceleration of 4 m/s^2. Find the net force on it.",2,"N")
# K = m v^2 / 2
add("CBSE","Find the kinetic energy of a 2 kg ball moving at 5 m/s.",25,"J")
add("NEET_UG","A 60 kg runner moves at 36 km/h. Find the runner's kinetic energy.",0.5*60*100,"J")
add("JEE_MAIN","A body of mass 4 kg has kinetic energy 200 J. Find its speed.",10,"m/s")
add("CBSE","A ball moving at 6 m/s has kinetic energy 9 J. Find its mass.",0.5,"kg")
# escape speed
add("JEE_ADV","Find the escape speed from a planet of mass 3e24 kg and radius 4e6 m. Take G = 6.67e-11 N m^2/kg^2.",math.sqrt(2*6.67e-11*3e24/4e6),"m/s")
add("JEE_MAIN","A moon has mass 7.35e22 kg and radius 1.74e6 m. Find the escape speed from it. Take G = 6.67e-11 N m^2/kg^2.",math.sqrt(2*6.67e-11*7.35e22/1.74e6),"m/s")
# Ohm
add("CBSE","A current of 0.4 A flows through a 30 ohm resistor. Find the potential difference across it.",12,"V")
add("CBSE","A 9 V battery drives a current through a 45 ohm resistor. Find the current.",0.2,"A")
add("NEET_UG","A potential difference of 6 V across a wire gives a current of 1.5 A. Find the resistance of the wire.",4,"ohm")
add("JEE_MAIN","A current of 250 mA flows through a resistor of 40 ohm. Find the potential difference across it.",10,"V")
# ideal gas
add("JEE_MAIN","3 mol of an ideal gas occupies 0.06 m^3 at 400 K. Find its pressure. (R = 8.314 J/(mol K))",3*8.314*400/0.06,"Pa")
add("NEET_UG","1 mol of an ideal gas at 300 K exerts a pressure of 100000 Pa. Find its volume. Take R = 8.314 J/(mol K).",8.314*300/1e5,"m^3")
add("JEE_ADV","2 mol of an ideal gas is kept in a volume of 0.04 m^3 at a pressure of 2e5 Pa. Find its temperature. Take R = 8.314 J/(mol K).",2e5*0.04/(2*8.314),"K")
# moles
add("CBSE","How many moles are there in 90 g of water? (Molar mass of water = 18 g/mol)",5,"mol")
add("NEET_UG","Find the number of moles in 11 g of carbon dioxide. Take molar mass 44 g/mol.",0.25,"mol")
add("JEE_MAIN","0.5 mol of a substance has a mass of 29.25 g. Find its molar mass.",58.5e-3,"kg/mol")
add("CBSE","Find the mass of 3 mol of methane. (Molar mass of methane = 16 g/mol)",0.048,"kg")
# molarity
add("CBSE","0.5 mol of NaCl is dissolved to make 2 L of solution. Find the molarity.",250,"mol/m^3")
add("NEET_UG","Calculate the molarity of a solution containing 0.2 mol of urea in 400 mL of solution.",500,"mol/m^3")
# Gibbs
add("JEE_MAIN","For a reaction, ΔH = -50 kJ/mol and ΔS = -120 J/(mol K). Find ΔG at 298 K.",-50000+298*120,"J/mol")
add("NEET_UG","Find ΔG at 500 K for a process with ΔH = 30 kJ/mol and ΔS = 100 J/(mol K).",30000-500*100,"J/mol")
add("JEE_ADV","For a reaction ΔH = 40 kJ/mol and ΔS = 125 J/(mol K). At what temperature is ΔG zero?",320,"K")
# quadratic, power rule
add("JEE_MAIN","Find the root of the quadratic with a = 1, b = -7, c = 10 given by the + sign of the quadratic formula.",5,"1")
add("CBSE","For a quadratic with coefficients a = 1, b = 2, c = -8, find the root given by the + sign of the quadratic formula.",2,"1")
open("eval/engine/verifier-dev-v1.yaml","w").write(
 "# EIE-04 development corpus (P1-M4). Correct solver outputs here measure false alarms;\n"
 "# their mutants measure catch rates. Not held out: written by the verifier's author.\n"
 + yaml.safe_dump({"set":"verifier-dev-v1","author":"agent:claude (also the verifier's author: development corpus, not evidence)",
   "note":"Original questions written for EIE; not from any book or past paper. Keys computed by script (docs/research/verifier-p1m4/generate-verifier-dev-v1.py).","items":items}, sort_keys=False, allow_unicode=True, width=200))
print(len(items))
