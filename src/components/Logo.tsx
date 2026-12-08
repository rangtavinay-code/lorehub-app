// The LoreHub logo drawn in code (no image): a straight pencil writes "Study Smart",
// then bends into the L. Also the small writing pencil used as the loading spinner.
import { useEffect } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { colors } from "../lib/theme";

export const LOGO_MS = 2500;

// Logo space is 900 x 287.
const W = 900;
const H = 287;
const NAME_BLACK = "M123.3 107.2A47.7 48 0 1 1 218.7 107.2A47.7 48 0 1 1 123.3 107.2ZM146 107A24.6 27 0 1 1 195.2 107A24.6 27 0 1 1 146 107ZM231 61H270C291 61 303 72.5 303 90.3C303 103 296 113 282.5 118L303 154H278L258.5 119.3H253.3V154H231ZM253.3 80V103H267.5C275.5 103 280 99 280 91.5C280 84 275.5 80 267.5 80ZM317 61H373.5V79.3H339.5V97.7H369.5V115.4H339.5V136H373.5V154H317ZM388.3 61H411V97.3H446V61H468.5V154H446V115.7H411V154H388.3Z";
const NAME_BLUE = "M484.7 61H507V116C507 128 512.5 134 523.2 134C534 134 539.5 128 539.5 116V61H562V115.5C562 141 546.5 155 523 155C499.5 155 484.7 141 484.7 115.5ZM578 61H618C638 61 649.4 70.5 649.4 85.2C649.4 95 644 102.5 634.5 106C645.5 109 651.6 117.5 651.6 128C651.6 144.5 639 154 618.5 154H578ZM600.5 79.3V98.5H614.5C622.5 98.5 626.7 95 626.7 88.8C626.7 82.7 622.5 79.3 614.5 79.3ZM600.5 115.3V136H615.5C624.5 136 629 132 629 125.6C629 119 624.5 115.3 615.5 115.3ZM661.7 142.5A13.5 12.6 0 1 1 688.7 142.5A13.5 12.6 0 1 1 661.7 142.5ZM702 61H724.5V154H702ZM741 61H763.5L801.3 118.5V61H823.7V154H801.3L763.4 96.3V154H741Z";
const TAG_DARK = "M417.2 184C416.8 184.3 416.7 185 416.7 193.7C416.7 207.2 416.7 207 413.9 204.8C401.9 195.4 387.6 211.7 396.6 224.4C400.9 230.5 408.5 231.2 414.8 226.2C415.6 225.5 416.5 225.5 416.5 226.1C416.6 226.2 416.6 226.8 416.7 227.4C416.8 229.1 418.7 229.9 420 228.8L420.6 228.3 420.7 206.5C420.8 184.8 420.8 184.8 420.3 184.3C419.7 183.7 418 183.6 417.2 184M301.4 188.2C294.9 189.4 291.3 193.2 291.2 198.7C291.1 204.5 296.1 208.6 305.1 210.1C308.4 210.7 313.6 213 314.8 214.6C320 220.9 311.2 228 301.2 225.5C298.2 224.7 297.4 224.1 294.9 220.8C293.9 219.4 291.6 219 290.6 220C289.5 221.3 293 226.1 296.1 227.6C306.9 232.9 320.4 227.6 320.4 218.1C320.4 211.9 315.7 208.1 305.9 206.3C297.9 204.8 293.8 200.5 295.8 195.8C298 190.5 309.3 189.8 313.2 194.7C314.5 196.4 314.7 196.5 316.3 196.5C318.8 196.5 318.6 194.7 315.8 191.7C313.2 189 306.5 187.3 301.4 188.2M336.5 193C336.1 193.4 336.1 193.9 336 197.8C336 203.1 336.1 203 332.6 203C329.8 203 329.4 203.2 329.5 204.8C329.6 206.2 330.2 206.5 333 206.5C336.3 206.5 336 205.4 336 217.8C336.1 229.8 336 229.1 338.1 229.1C340 229.1 339.9 229.8 340 218C340.1 205.3 339.8 206.5 343.4 206.5C346.2 206.5 346.8 206.2 346.6 204.6C346.3 203.1 346.2 203 343.8 203C340 203 340.2 203.3 340.2 197.8C340.3 192.8 340.2 192.5 338.2 192.5C337.4 192.5 336.9 192.6 336.5 193M432.9 202.4C432.5 202.8 432.9 203.7 437.7 213.3C443.9 225.8 443.5 223.8 441 229.1C440.5 230.2 439.8 231.6 439.6 232.3C439.3 232.9 438.7 234.1 438.4 234.9C434.3 243.7 434.3 243.6 436.8 243.7C438.8 243.8 439.3 243.5 440 241.9C440.2 241.3 441 239.7 441.7 238.3C442.4 236.8 443 235.3 443.1 235C443.2 234.7 443.7 233.6 444.1 232.6C444.6 231.7 445.5 229.6 446.1 228.1C446.8 226.6 447.7 224.6 448.2 223.6C448.6 222.6 449 221.7 449 221.6C449 221.5 449.2 221 449.5 220.5C449.7 220 450 219.3 450.1 219C450.2 218.7 450.6 217.7 451 216.9C451.4 216.1 452.1 214.6 452.4 213.8C453.1 212.1 453.6 210.8 455.2 207.6C455.6 206.6 456 205.7 456 205.6C456 205.5 456.2 204.9 456.5 204.4C457.4 202.8 457.2 202.4 455.2 202.3C452.8 202.2 452.9 202.1 450.8 207.3C450.4 208.4 449.8 209.7 449.6 210.1C449.4 210.5 448.7 212.1 448.1 213.6C447.5 215.1 446.8 216.8 446.5 217.4C446.3 217.9 446 218.6 445.9 218.8C445.5 220.1 444.9 219.2 439.8 208.4C437.3 203.2 437.2 203 436.6 202.6C436.1 202.2 433.2 202.1 432.9 202.4M378.6 202.7C377.2 202.8 377.2 203 377.1 210.1C377 218.8 376.4 221.2 373.7 223.6C370.6 226.4 365.4 226.2 363.8 223.2L363.1 221.9 363.1 212.8C363 202.3 363.1 202.8 360.9 202.8C358.7 202.8 358.7 202.4 358.8 211C358.8 220.2 359 222.3 360 224.5C362.9 230.2 369.8 231.1 375.4 226.5C376.8 225.3 377 225.4 377.2 227.3C377.5 229.1 377.5 229 378.9 229.2C381.3 229.4 381.1 230.3 381.2 216.2C381.3 201.7 381.4 202.4 378.6 202.7M403.9 206.8C394.1 210.9 396.7 225.4 407.3 225.4C417.2 225.4 420.1 211.3 411.1 207.1C409.1 206.1 405.7 206 403.9 206.8";
const TAG_BLUE = "M499.4 188.2C492.8 189.2 489.1 193 489.1 198.9C489.1 204.7 492.5 207.7 501.3 209.8C510.9 212 514.2 214.4 514 218.8C513.6 225.9 500.1 228.6 494.3 222.7C493.7 222.1 493.3 221.5 493.3 221.3C493.3 219.7 488.9 218.6 488.2 220.1C487.6 221.6 490.9 226.2 493.7 227.6C504.4 233 518.3 227.7 518.4 218.2C518.4 212.1 514.8 209 504.8 206.5C503.2 206.1 501.4 205.6 500.9 205.4C500.3 205.2 499.7 205 499.4 205C499 205 497.3 204.2 496.1 203.4C493.3 201.5 492.3 198 493.8 195.4C496.8 190.4 507.4 190.1 511.2 195L512.3 196.5 514.1 196.4C516.7 196.3 516.5 194.5 513.6 191.6C511 189 504.3 187.4 499.4 188.2M653.1 192.4C651.7 192.6 651.6 192.9 651.6 197.7C651.6 203.1 651.7 203 648.2 203C645.3 203 645 203.2 645 204.8C645 206.3 645.3 206.5 648.2 206.5C650 206.5 650.6 206.6 651 207L651.6 207.5 651.8 218C651.9 229.9 651.8 229.3 653.8 229.3C655.8 229.3 655.8 229.6 655.8 217.9C655.8 205.5 655.5 206.5 658.9 206.5C661.7 206.5 662.3 206.2 662.3 204.6C662.3 203.2 662.1 203.2 659 203C655.6 202.8 655.8 203.1 655.8 197.6C655.8 192.5 655.5 192.1 653.1 192.4M540.9 202.2C539.7 202.5 538.1 203.4 537 204.3C535.6 205.5 535 205.4 535 204.1C535 203.1 534.5 202.8 532.9 202.8C530.6 202.8 530.8 201.6 530.8 215.7C530.8 229.9 530.7 229.3 532.7 229.2C534.9 229.2 534.9 229.2 535 220.8C535 214.7 535.1 213.8 535.5 212.6C537.2 207.6 541.3 205.1 544.9 206.7C547.7 208 548 209.2 548.2 220C548.3 229.6 548.2 229.3 550.1 229.3C552.2 229.3 552.1 229.7 552.3 219.8C552.4 210.2 552.3 211 554.1 208.7C556.8 205.2 562 205.5 563.7 209.2L564.4 210.6 564.5 219.7C564.6 229.9 564.5 229.2 566.7 229.2C567.7 229.2 568 229.2 568.2 228.8C568.6 228.2 568.6 212.6 568.3 210.1C567.2 202.2 558.4 199.2 552.8 204.9C551.3 206.5 551 206.5 549.7 204.9C547.9 202.8 543.6 201.4 540.9 202.2M591.9 202.2C581.1 204.8 577.6 217.8 585.5 226C590.2 230.8 596.4 230.9 602.6 226.2C603.8 225.2 604.3 225.5 604.3 227.3C604.3 229.1 606.6 230.1 607.8 228.8C608.5 228.1 608.5 203.8 607.9 203.1C606.8 202 604.3 202.8 604.3 204.2C604.3 206.3 603.9 206.4 602 205C598.9 202.7 594.6 201.5 591.9 202.2M631.9 202.5C631.3 202.8 630.3 203.6 629.6 204.2C627.9 205.8 627.6 205.8 627.4 204.4C627.3 203 627.3 203 626.1 202.7C623.1 202.1 623.2 201.6 623.3 216.3C623.4 230.2 623.3 229.3 625.5 229.2C627.5 229.1 627.5 229.1 627.5 221.4C627.5 212.8 627.8 211.4 630.4 208.5C632.3 206.4 633.4 206.1 635.2 207C636.7 207.8 637 207.4 636.8 205.2C636.6 202 634.8 201.1 631.9 202.5M592.4 206.5C586 208 583.2 216.3 587.3 221.6C591.8 227.4 600 226.5 603.1 219.9C606.5 212.7 600.1 204.7 592.4 206.5";

// The pencil has its own, bigger space (PENCIL units of it = 1 logo unit). Its body is
// stored as [distance along the pencil, distance from its middle] pairs: a start point,
// then 3 points per curve. That is what lets bend() draw it straight, as the L, or between.
const PENCIL = 0.2333;
const LEFT = [-617.3,-30.7,-620.2,-25.6,-622.9,-18,-624.1,-11.1,-624.7,-7.9,-624.9,-1.8,-624.6,3,-624.6,3,-588.1,3,-588.1,3,-588.2,2.1,-588.2,1.2,-588.2,0.3,-588.2,-11.3,-581.3,-20.2,-569.9,-23.4,-569,-23.6,-567.6,-23.8,-562.3,-23.9,-556.9,-24,-547.5,-24.1,-530.3,-24.1,-513.1,-24.1,-488.2,-24.1,-451.7,-24.1,-430.6,-24.1,-410.6,-24,-393.1,-24,-375.6,-24,-360.8,-23.9,-350.1,-23.9,-339.4,-23.8,-332.8,-23.8,-331.9,-23.7,-319,-23,-300.2,-21.1,-292.7,-19.7,-282.4,-17.9,-274.6,-16.4,-267.7,-14.7,-260.8,-13,-254.7,-11.2,-247.5,-8.8,-230.7,-3.2,-219.9,0.9,-205.3,6.8,-198.9,8.7,-186.8,12.5,-185.2,13.3,-184.9,13.5,-183.8,13.9,-182.6,14.2,-177.7,15.6,-164.5,20.1,-158.6,22.1,-153.9,23.6,-142,27.8,-137.8,29.4,-126.5,33.3,-113.5,38.4,-100.9,44.1,-98.6,45,-96.3,45.9,-93.9,46.8,-93.9,46.8,-101.9,35.4,-108.4,23.7,-113.8,11.8,-118.3,-0.2,-118.3,-0.2,-131.8,-7.1,-143.8,-12.6,-155.3,-16.8,-164.7,-21.2,-174.9,-24.8,-185.8,-27.7,-196.3,-31.6,-207.6,-35.2,-219.3,-38.5,-221.6,-39.3,-224.9,-40.6,-226.7,-41.4,-232.9,-44.6,-248.4,-49.8,-261.9,-53.1,-269.3,-54.9,-276.3,-56.3,-283.7,-57.6,-291.1,-58.8,-298.9,-59.8,-307.7,-60.7,-307.7,-60.7,-318.3,-61.7,-318.3,-61.7,-318.3,-61.7,-332.4,-61.7,-351.2,-61.7,-370,-61.7,-393.5,-61.7,-412.3,-61.7,-431.1,-61.7,-445.2,-61.7,-445.2,-61.7,-485.8,-61.7,-513.5,-61.7,-532.4,-61.7,-551.4,-61.6,-561.6,-61.6,-567.5,-61.5,-573.3,-61.3,-574.8,-61.2,-576,-60.9,-584.8,-58.9,-592.9,-55.3,-599.9,-50.2,-606.9,-45.1,-612.8,-38.5,-617.3,-30.7];
const RIGHT = [-588.2,0.3,-588.2,0.2,-588.2,0.1,-588.2,0,-588.2,0,-624.7,0,-624.7,0,-624.7,2.5,-624.5,5,-624.3,6.8,-623.2,14.5,-621.1,21.1,-617.2,28.5,-613.8,34.9,-611.4,38.5,-608.2,42.4,-599.6,52.6,-591,57.6,-576.4,61,-576.4,61,-572,62,-572,62,-572,62,-563.4,62,-550.5,62,-537.6,62.1,-520.4,62.1,-503.2,62.2,-486,62.2,-468.8,62.2,-455.9,62.3,-443,62.3,-434.4,62.3,-434.4,62.3,-410.7,62.4,-390.1,62.4,-372.4,62.5,-354.7,62.5,-340,62.6,-328.1,62.7,-316.2,62.8,-307.1,62.8,-300.6,62.9,-294.2,63,-290.3,63.1,-289,63.2,-277.2,64,-265.7,65.2,-254.9,66.9,-244.1,68.5,-232.6,70.5,-215,72.1,-196.9,72.5,-180.5,72.6,-166.2,72.5,-151.7,71.6,-132.1,69.9,-122.7,69,-111.8,67.6,-93.5,65,-85.1,64,-77.5,62.9,-77.2,62.2,-83.5,61.2,-101.7,57,-119.9,55,-143.1,53.9,-156.1,52.3,-168.5,50.9,-181.1,49.6,-193.3,47.6,-205.7,45.6,-219.3,43.5,-236.3,39.2,-252.5,34.5,-264.3,32.3,-274.5,30.4,-282.9,29.1,-291.8,28.1,-300.7,27.1,-310,26.3,-321.8,25.7,-324,25.6,-329.9,25.4,-339.9,25.3,-349.9,25.2,-363.8,25.1,-382.2,25,-400.5,24.9,-423.2,24.9,-450.5,24.8,-450.5,24.8,-463.8,24.8,-481.4,24.7,-499.1,24.7,-521.2,24.7,-538.8,24.7,-556.5,24.6,-569.7,24.6,-569.7,24.6,-569.7,24.6,-572.4,23.5,-572.4,23.5,-575.7,22.3,-579.1,20.2,-581.5,17.8,-585.6,13.9,-588.2,7,-588.2,0.3];
const INK = [-44.4,23.2,-61.3,19.5,-76.2,15.5,-89.4,11.5,-101.7,6.5,-112.7,1.8,-122.8,-2.2,-122.7,-2.1,-119.3,9.2,-115.3,20.5,-110.5,31.6,-104.7,42.6,-104.7,42.6,-103.5,43.1,-102.2,43.6,-100.9,44.1,-95.4,46.2,-90.3,48,-81.8,51.2,-72.7,54,-59.4,57.4,-36.1,61.4,-18.7,62.9,-5.7,63.2,6.1,63.1,15.4,63,26.5,63,43.9,63,55.1,63,69.3,63.1,83.1,63.2,96.9,63.3,110.4,63.5,120.2,63.6,139.7,63.9,156,64.1,156.4,63.9,156.8,63.8,156.9,62.3,157,53.5,157.1,44.8,157,28.7,157,-0.5,157,-0.5,157,-16.5,157,-32.6,156.9,-48.7,156.9,-64.7,156.9,-64.7,156.9,-64.7,143,-64.7,129.1,-64.7,115.2,-64.8,101.3,-64.8,101.3,-64.8,79.8,-64.9,63.5,-64.9,50.4,-64.7,37.3,-64.6,27.3,-64.3,18.5,-63.9,9.7,-63.5,2,-62.9,-4.6,-62.2,-15.6,-61.7,-25.9,-61.7,-35.4,-61.8,-44.8,-62.8,-53.5,-63.7,-61.7,-64.3,-69.7,-65.6,-77.3,-66.4,-84.5,-66.8,-92.8,-67.9,-100.7,-68.5,-108.4,-68.6,-116.1,-69.3,-123.6,-69.3,-131,-68.8,-138.5,-68.8,-146,-68.3,-153.6,-67.1,-161.1,-66.4,-167.9,-65.6,-175.2,-64.2,-182.5,-63.3,-190.3,-62.1,-199.8,-60.7,-205.8,-60.2,-214.6,-59.4,-221.7,-59,-228.9,-59,-234.4,-59.1,-234,-58.3,-233.9,-57.9,-233.5,-57.8,-226.8,-56.2,-219,-54.9,-208.8,-52.9,-199.9,-51.2,-189,-50.1,-178.5,-48.6,-168.4,-46.6,-158.1,-45.6,-148.1,-43.9,-138.3,-41.6,-128.3,-40.2,-118.4,-38,-108.4,-35.1,-103.2,-33.9,-95.8,-32.1,-92,-31,-90.4,-30.6,-88.8,-30.3,-87.2,-29.9,-86,-29.7,-82.9,-28.9,-80.3,-28.4,-69,-26.2,-58.8,-24.5,-48.2,-22.9,-37.6,-22.2,-26.7,-21.6,-14.2,-21.4,-3.8,-22.1,2.2,-22.7,6.4,-22.9,8.7,-23.1,13,-23.4,16,-23.7,19.9,-24,27.4,-24.3,37.5,-24.6,47.6,-25,60.2,-25.2,74.3,-25.5,87.7,-25.8,103.9,-26.1,110.1,-26.3,110.1,-26.3,121.5,-26.6,121.5,-26.6,121.5,-26.6,121.4,-0.8,121.4,-0.8,121.4,-0.8,121.3,24.9,121.3,24.9,121.3,24.9,107.7,24.7,107.7,24.7,104,24.6,96.8,24.5,88.4,24.5,79.9,24.4,70.1,24.4,61,24.4,45.8,24.4,33.2,24.5,22.1,24.8,10.9,25.1,1.1,25.5,-10.1,25.8,-21.5,25.5,-32.5,24.7,-44.4,23.2];
const MIDDLE = Array.from({ length: 24 }, (_, i) => 90 - (i / 23) * 651); // along the middle line, nib to end
const NIB = "M546.9 603.5C546.7 614 546.6 642.9 546.6 667.7C546.6 706.2 546.7 713 547.2 713.2C547.6 713.3 552 711.7 556.9 709.6C572.9 702.8 575.4 701.8 577 701C577.9 700.6 583.2 698.3 588.8 696C594.3 693.6 599.9 691.2 601.2 690.6C602.5 690.1 607.1 688.1 611.5 686.2C615.9 684.3 620 682.5 620.7 682.2L621.8 681.5L622 670.6C622.1 664.6 622 649.9 621.8 638L621.5 616.4L615.6 613.8C611.6 612.1 607.5 610.3 603.5 608.5C594.3 604.5 580.1 598.3 570.9 594.4C566.4 592.5 562.1 590.6 561.3 590.3C557 588.3 547.8 584.4 547.5 584.4C547.3 584.4 547 593 546.9 603.5";
const LEAD = "M633.8 648.9C633.8 664.2 634 676.8 634.2 676.8C634.6 676.8 658.3 666.6 665.6 663.2C668.5 661.9 672 660.4 673.3 659.9C676.9 658.6 681.7 655.3 683.2 653C685.7 649.4 684.7 645 680.5 641.9C679.6 641.2 676.7 639.7 674.2 638.5C671.1 637.2 668 635.8 664.9 634.4C659.9 632.2 654.9 630 650 627.8C644.3 625.3 638.5 622.7 637.2 622.1C635.8 621.5 634.5 621 634.3 621C634 621 633.8 631.2 633.8 648.9";
const VIEW_BOX = "-335.5 49 2040 1200"; // centred on the pencil's tip, so turning the view turns it on its tip

const CORNER = 150; // radius of the L's corner
const ARC = (CORNER * Math.PI) / 2;

// amount: 0 = straight, 1 = the L.
function bend(along: number, side: number, amount: number) {
  "worklet";
  if (along >= 0) return (373 + along).toFixed(1) + " " + (648 - side).toFixed(1);
  const r = CORNER / Math.max(amount, 0.001);
  const turn = Math.min(-along, ARC) / r;
  const rest = Math.max(0, -along - ARC);
  const x = 373 - Math.sin(turn) * (r - side) - rest * Math.cos(turn);
  const y = 648 - r + Math.cos(turn) * (r - side) - rest * Math.sin(turn);
  return x.toFixed(1) + " " + y.toFixed(1);
}
function outline(p: number[], amount: number) {
  "worklet";
  let d = "M" + bend(p[0], p[1], amount);
  for (let i = 2; i < p.length; i += 2) d += (i % 6 === 2 ? "C" : " ") + bend(p[i], p[i + 1], amount);
  return d + "Z";
}
function middle(amount: number) {
  "worklet";
  let d = "";
  for (let i = 0; i < MIDDLE.length; i++) d += (i ? "L" : "M") + bend(MIDDLE[i], 0, amount);
  return d;
}

const DAY = { ink: "#111111", end: "#1a1780", light: "#4340ea", mid: "#2e2bc4", corner: "#0c0a3a" };
const NIGHT = { ink: colors.nightInk, end: colors.primary, light: "#8584ff", mid: "#6a68f5", corner: "#8f8ee0" };

// Gradient ids carry the colour set: on web they are shared by the whole page.
// Their slant runs along the pencil both when it is straight and when it is the L.
function Gradients({ night }: { night: boolean }) {
  const c = night ? NIGHT : DAY;
  const id = night ? "logoNight" : "logoDay";
  return (
    <Defs>
      <LinearGradient id={id + "L"} gradientUnits="userSpaceOnUse" x1="223" y1="118" x2="487" y2="327">
        <Stop offset="0" stopColor={c.light} />
        <Stop offset="0.65" stopColor={c.mid} />
        <Stop offset="1" stopColor={c.corner} />
      </LinearGradient>
      <LinearGradient id={id + "R"} gradientUnits="userSpaceOnUse" x1="265" y1="118" x2="384" y2="212">
        <Stop offset="0" stopColor={c.end} />
        <Stop offset="1" stopColor={c.light} />
      </LinearGradient>
      <LinearGradient id={id + "N"} x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#ff8a2a" />
        <Stop offset="0.6" stopColor="#fb3d1d" />
        <Stop offset="1" stopColor="#ff7a2a" />
      </LinearGradient>
    </Defs>
  );
}

const APath = Animated.createAnimatedComponent(Path);

function BendPath({ points, amount, fill }: { points: number[]; amount: SharedValue<number>; fill: string }) {
  const props = useAnimatedProps(() => ({ d: outline(points, amount.value) }));
  return <APath animatedProps={props} d={outline(points, 1)} fill={fill} />;
}
function BendLine({ amount, width }: { amount: SharedValue<number>; width: number }) {
  const props = useAnimatedProps(() => ({ d: middle(amount.value) }));
  return <APath animatedProps={props} d={middle(1)} fill="none" stroke="#fff" strokeWidth={width} strokeLinecap="round" />;
}

const clamp = (v: number) => {
  "worklet";
  return Math.max(0, Math.min(1, v));
};
const part = (t: number, from: number, to: number) => {
  "worklet";
  return clamp((t - from) / (to - from));
};
const mix = (a: number, b: number, p: number) => {
  "worklet";
  return a + (b - a) * p;
};
const easeOut = (p: number) => {
  "worklet";
  return 1 - Math.pow(1 - p, 3);
};
const easeInOut = (p: number) => {
  "worklet";
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
};
const overshoot = (p: number) => {
  "worklet";
  return 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2);
};

const START = 286; // the tagline's left and right ends
const END = 668;
const HOLD = 120; // degrees: how a hand holds a pencil

// Where the pencil's tip is, and its turn, t milliseconds in.
function pose(t: number) {
  "worklet";
  if (t < 680) {
    const p = easeOut(part(t, 180, 680));
    return { x: mix(470, START, p), y: mix(60, 214, p), turn: HOLD + 25 * (1 - p) };
  }
  if (t < 1680) {
    const p = part(t, 680, 1680);
    const ends = Math.min(1, p * 12, (1 - p) * 12);
    return { x: mix(START, END, p), y: 214 + 13 * Math.sin(p * Math.PI * 18) * ends, turn: HOLD + 4 * Math.sin(p * Math.PI * 9) };
  }
  const p = easeInOut(part(t, 1680, 2280));
  return { x: mix(END, 204.2, p), y: mix(214, 183, p) - 60 * Math.sin(Math.PI * p), turn: HOLD * (1 - p) };
}

/** Plays once when it appears (LOGO_MS long). play={false} shows the finished logo. Needs a white background. */
export function AnimatedLogo({ width, play = true }: { width: number; play?: boolean }) {
  const u = width / W;
  const height = H * u;
  const t = useSharedValue(play ? 0 : LOGO_MS);
  useEffect(() => {
    if (play) t.value = withTiming(LOGO_MS, { duration: LOGO_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- start once

  const amount = useDerivedValue(() => overshoot(part(t.value, 1900, 2500)) * (t.value > 1900 ? 1 : 0));
  const name = useAnimatedStyle(() => {
    const p = easeOut(part(t.value, 0, 420));
    return { opacity: p, transform: [{ translateY: 14 * u * (1 - p) }] };
  });
  // The tagline is uncovered by two boxes sliding opposite ways: no layout work per frame.
  const cover = useAnimatedStyle(() => ({ transform: [{ translateX: (t.value < 680 ? -W : Math.min(pose(Math.min(t.value, 1679)).x, END) - W) * u }] }));
  const tag = useAnimatedStyle(() => ({ transform: [{ translateX: (t.value < 680 ? W : W - Math.min(pose(Math.min(t.value, 1679)).x, END)) * u }] }));
  const pw = 2040 * PENCIL * u;
  const ph = 1200 * PENCIL * u;
  const pencil = useAnimatedStyle(() => {
    const p = pose(t.value);
    return {
      opacity: part(t.value, 180, 330),
      transform: [{ translateX: p.x * u - pw / 2 }, { translateY: p.y * u - ph / 2 }, { rotate: p.turn + "deg" }],
    };
  });
  const halo = useAnimatedStyle(() => ({ opacity: 1 - part(t.value, 2180, 2300) }));
  const box = { width, height };

  return (
    <View style={box} accessible accessibilityRole="image" accessibilityLabel="LoreHub" pointerEvents="none">
      <Animated.View style={[s.layer, box, name]}>
        <Svg width={width} height={height} viewBox="0 0 900 287">
          <Path d={NAME_BLACK} fill="#000" fillRule="evenodd" />
          <Path d={NAME_BLUE} fill="#3233c9" fillRule="evenodd" />
        </Svg>
      </Animated.View>
      <View style={[s.layer, box, s.clip]}>
        <Animated.View style={[box, s.clip, cover]}>
          <Animated.View style={[box, tag]}>
            <Svg width={width} height={height} viewBox="0 0 900 287">
              <Path d={TAG_DARK} fill="#1f2331" fillRule="evenodd" />
              <Path d={TAG_BLUE} fill="#3233d6" fillRule="evenodd" />
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
      <Animated.View style={[s.layer, { width: pw, height: ph }, pencil]}>
        {/* White edge, so the pencil stays clear while it crosses the letters. */}
        <Animated.View style={[s.layer, halo]}>
          <Svg width={pw} height={ph} viewBox={VIEW_BOX}>
            <BendLine amount={amount} width={170} />
            <Path d={NIB + LEAD} fill="#fff" stroke="#fff" strokeWidth={46} strokeLinejoin="round" />
          </Svg>
        </Animated.View>
        <Svg style={s.layer} width={pw} height={ph} viewBox={VIEW_BOX}>
          <Gradients night={false} />
          <BendLine amount={amount} width={84} />
          <BendPath points={INK} amount={amount} fill={DAY.ink} />
          <BendPath points={LEFT} amount={amount} fill="url(#logoDayL)" />
          <BendPath points={RIGHT} amount={amount} fill="url(#logoDayR)" />
          <Path d={NIB} fill="url(#logoDayN)" />
          <Path d={LEAD} fill={DAY.ink} />
        </Svg>
      </Animated.View>
    </View>
  );
}

const BENT = { ink: outline(INK, 1), left: outline(LEFT, 1), right: outline(RIGHT, 1) };

/** The pencil L alone, still, in a white rounded box like the app icon. */
export function LogoMark({ size }: { size: number }) {
  return (
    <View style={[s.mark, { width: size, height: size, borderRadius: size * 0.27 }]} accessible accessibilityRole="image" accessibilityLabel="LoreHub">
      <Svg width={size - 2} height={size - 2} viewBox="-49 -61 944 944">
        <Gradients night={false} />
        <Path d={BENT.ink} fill={DAY.ink} />
        <Path d={BENT.left} fill="url(#logoDayL)" />
        <Path d={BENT.right} fill="url(#logoDayR)" />
        <Path d={NIB} fill="url(#logoDayN)" />
        <Path d={LEAD} fill={DAY.ink} />
      </Svg>
    </View>
  );
}

// Spinner space is 240 x 240. The tip follows exactly the wave it leaves behind.
const FROM = 34;
const TO = 206;
const wave = (x: number) => {
  "worklet";
  return 200 + 9 * Math.sin(((x - FROM) / (TO - FROM)) * Math.PI * 6);
};
const WAVE = "M" + Array.from({ length: 44 }, (_, i) => FROM + i * 4 + " " + wave(FROM + i * 4).toFixed(1)).join("L");
const STRAIGHT = { ink: outline(INK, 0), left: outline(LEFT, 0), right: outline(RIGHT, 0) };

export function LogoSpinner({ size = 64, night = false, style }: { size?: number; night?: boolean; style?: StyleProp<ViewStyle> }) {
  const u = size / 240;
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.linear, reduceMotion: ReduceMotion.Never }), -1, false, undefined, ReduceMotion.Never);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- start once

  const tip = useDerivedValue(() => {
    const back = easeInOut(part(t.value, 0.66, 1));
    const x = back ? mix(TO, FROM, back) : mix(FROM, TO, part(t.value, 0, 0.66));
    return { x, y: back ? 200 - 22 * Math.sin(Math.PI * back) : wave(x), back };
  });
  const pw = 2040 * 0.19 * u;
  const ph = 1200 * 0.19 * u;
  const pencil = useAnimatedStyle(() => ({
    transform: [
      { translateX: tip.value.x * u - pw / 2 },
      { translateY: tip.value.y * u - ph / 2 },
      { rotate: 125 + 3 * Math.sin(t.value * Math.PI * 2) + "deg" },
    ],
  }));
  const ink = useAnimatedStyle(() => ({ opacity: 1 - clamp(tip.value.back * 1.6), transform: [{ translateX: (tip.value.back ? 0 : tip.value.x - 240) * u }] }));
  const line = useAnimatedStyle(() => ({ transform: [{ translateX: (tip.value.back ? 0 : 240 - tip.value.x) * u }] }));
  const box = { width: size, height: size };
  const c = night ? NIGHT : DAY;
  const id = night ? "logoNight" : "logoDay";

  return (
    <View style={[s.center, style]} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" pointerEvents="none">
      <View style={box}>
        <View style={[s.layer, box, s.clip]}>
          <Animated.View style={[box, s.clip, ink]}>
            <Animated.View style={[box, line]}>
              <Svg width={size} height={size} viewBox="0 0 240 240">
                <Path d={WAVE} fill="none" stroke={night ? NIGHT.light : colors.primary} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </Animated.View>
          </Animated.View>
        </View>
        <Animated.View style={[s.layer, { width: pw, height: ph }, pencil]}>
          <Svg width={pw} height={ph} viewBox={VIEW_BOX}>
            <Gradients night={night} />
            <Path d={STRAIGHT.ink} fill={c.ink} />
            <Path d={STRAIGHT.left} fill={"url(#" + id + "L)"} />
            <Path d={STRAIGHT.right} fill={"url(#" + id + "R)"} />
            <Path d={NIB} fill={"url(#" + id + "N)"} />
            <Path d={LEAD} fill={c.ink} />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0 },
  clip: { overflow: "hidden" },
  mark: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  center: { alignItems: "center", justifyContent: "center" },
});
