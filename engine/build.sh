#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
cc -O2 -Ivendor/time64/include -c vendor/time64/src/time64.c -o build/time64.o
c++ -std=c++17 -O2 -Ivendor/time64/include -Ivendor/utctime/include -Ivendor/NFDRS4/include run_nfdrs.cpp vendor/NFDRS4/src/*.cpp vendor/utctime/src/utctime.cpp build/time64.o -o build/nfdrs4
echo "Built USFS NFDRS4 adapter."
