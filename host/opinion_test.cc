// Says what Windows thinks of the files it is given: opinion_test.exe file...
#include <cstdio>
#include "platform.h"
std::filesystem::path FsPath(const std::string& s) { return std::filesystem::path(s); }
int main(int n, char** args) {
  for (int i = 1; i < n; i++) printf("%s\n%s\n", args[i], Opinion(args[i]).c_str());
}
